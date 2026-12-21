import os
from pathlib import Path
import pandas as pd
import numpy as np
from sqlalchemy import create_engine
from sqlalchemy import text
from sklearn.ensemble import IsolationForest
from sklearn.model_selection import GridSearchCV
from sklearn.metrics import roc_auc_score, precision_score, recall_score
from tensorflow.keras.models import Sequential
from tensorflow.keras.layers import Dense
from tensorflow.keras.callbacks import EarlyStopping
from xgboost import XGBClassifier
import matplotlib.pyplot as plt
import json
import joblib
from tensorflow.keras.models import load_model

# Define a helper to find anomalous features for a row
def get_anomalous_features(row, feature_means, feature_stds, threshold=2.0):
    """Return features where value deviates from mean by threshold*std."""
    anomalous_feats = {}
    for feat in FEATURES:
        if feature_stds[feat] > 0:  # avoid division by zero
            z_score = abs((row[feat] - feature_means[feat]) / feature_stds[feat])
            if z_score >= threshold:
                anomalous_feats[feat] = row[feat]
    return anomalous_feats

# Configuration
# Set these in your environment (see .env.example). Do not hard-code passwords.
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD")
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_NAME = os.getenv("DB_NAME", "ai_health_prototype_2")
if not DB_PASSWORD:
    raise SystemExit("DB_PASSWORD is not set. Export it or load .env before running this script.")

# Project root is the folder above models/, so paths work on any machine.
BASE_PATH = Path(__file__).resolve().parent.parent
MODEL_DIR = (BASE_PATH / "models").as_posix()
PREPROCESS_DIR = (BASE_PATH / "Pre_Process").as_posix()
FEATURES = [
    'bp', 'thrombolysis', 'trestbps', 'c_p_k', 'ck_mb',
    's_cr', 's_sodium', 'platelet_count',
    'bgr', 'b_urea', 's_potassium', 's_chloride',
    'esr', 'wbc', 'rbc', 'hemoglobin', 'p_c_v',
    'm_c_v', 'm_c_h', 'm_c_h_c', 'neutrophil', 'lympho',
    'monocyte', 'eosino', 'cp', 'chol', 'fbs', 'restecg',
    'thalach', 'exang', 'oldpeak', 'slope', 'ca', 'thal',
    'num', 'sk', 'reaction', 'follow_up'
]
# From preprocessing
engine = create_engine(f'mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}/{DB_NAME}')

# Add meta-data in the model_registry
model_metadata = [
    {'model_id': 1, 'model_name': 'IsolationForest', 'version': 'v1', 'artifact_path': f'{MODEL_DIR}/iso_forest_2.pkl', 'metrics': '{}'},
    {'model_id': 2, 'model_name': 'DenseAutoencoder', 'version': 'v1', 'artifact_path': f'{MODEL_DIR}/autoencoder_2.h5', 'metrics': '{}'},
    {'model_id': 3, 'model_name': 'XGBoost', 'version': 'v1', 'artifact_path': f'{MODEL_DIR}/xgb_2.pkl', 'metrics': '{}'}
]

# ============================
# 1. MODEL_REGISTRY — avoid duplicate model_id
# ============================
with engine.connect() as conn:
    existing_ids = pd.read_sql("SELECT model_id FROM model_registry", conn)['model_id'].tolist()

# Filter out models whose IDs already exist
new_models = [m for m in model_metadata if m['model_id'] not in existing_ids]

if new_models:
    pd.DataFrame(new_models).to_sql('model_registry', engine, if_exists='append', index=False)
    print(f"Inserted {len(new_models)} new models.")
else:
    print("No new models to insert — all model_ids already exist.")

# Load prepared data (adjust paths if you saved CSVs)
X_unsupervised = pd.read_csv(f'{PREPROCESS_DIR}/prepared_unsupervised_2.csv')
X_train = pd.read_csv(f'{PREPROCESS_DIR}/X_train_sup_2.csv')
y_train = pd.read_csv(f'{PREPROCESS_DIR}/y_train_sup_2.csv').values.ravel()
X_test = pd.read_csv(f'{PREPROCESS_DIR}/X_test_2.csv')
y_test = pd.read_csv(f'{PREPROCESS_DIR}/y_test_2.csv').values.ravel()

# For full predictions/alerts, load full supervised data if needed; assuming X_unsupervised has same features, but for XGBoost need labels for training
# But for alerts, we'll predict on full X_unsupervised assuming it's feature-only
X_full = X_unsupervised.values  # For unsupervised and full predictions
query = """
SELECT 
    hd.data_id,
    hd.patient_id,
    l.bp, l.thrombolysis, t.trestbps, l.c_p_k, l.ck_mb,
    l.s_cr, l.s_sodium, l.platelet_count,
    l.bgr, l.b_urea, l.s_potassium, l.s_chloride,
    l.esr, l.wbc, l.rbc, l.hemoglobin, l.p_c_v,
    l.m_c_v, l.m_c_h, l.m_c_h_c, l.neutrophil, l.lympho,
    l.monocyte, l.eosino,
    t.cp, t.chol, t.fbs, t.restecg, t.thalach, t.exang, t.oldpeak, 
    t.slope, t.ca, t.thal, t.num,
    a.sk, a.reaction,
    o.follow_up
FROM heart_data hd
LEFT JOIN heart_data_lab_results l ON hd.data_id = l.data_id
LEFT JOIN heart_data_tests t ON hd.data_id = t.data_id
LEFT JOIN heart_data_allergy a ON hd.data_id = a.data_id
LEFT JOIN heart_data_outcomes o ON hd.data_id = o.data_id
"""
df_orig = pd.read_sql(query, engine)
#Assuming that df_orig aligns with X_full row-wise

# Precompute means and stds for anomalous features
feature_means = df_orig[FEATURES].mean()
feature_stds = df_orig[FEATURES].std()

# Function to check for existing alerts and insert only new ones
def insert_alerts_without_duplicates(alerts_df, table_name='anomaly_alerts'):
    with engine.connect() as conn:
        # Fetch existing (patient_id, model_id, details, anomaly_score) combinations
        existing = pd.read_sql(
            f"SELECT patient_id, model_id, details, anomaly_score FROM {table_name}",
            conn
        )
        existing_set = set(zip(
            existing['patient_id'],
            existing['model_id'],
            existing['details'],
            existing['anomaly_score']
        ))
        
        # Create composite key in incoming alerts
        alerts_df['key'] = list(zip(
            alerts_df['patient_id'],
            alerts_df['model_id'],
            alerts_df['details'],
            alerts_df['anomaly_score']
        ))
        
        # Filter only new alerts
        new_alerts = alerts_df[~alerts_df['key'].isin(existing_set)].drop(columns=['key'])
        
        if not new_alerts.empty:
            new_alerts.to_sql(table_name, engine, if_exists='append', index=False)
            print(f"Inserted {len(new_alerts)} new alerts for model {alerts_df['model_id'].iloc[0]}.")
        else:
            print(f"No new alerts to insert for model {alerts_df['model_id'].iloc[0]}.")

# Step 1: Train Isolation Forest with optimization
iso_params = {'n_estimators': [50, 100, 200], 'max_samples': ['auto', 0.5, 0.75], 'contamination': [0.1]}
iso_grid = GridSearchCV(IsolationForest(random_state=42), iso_params, cv=3, scoring='neg_mean_squared_error')
iso_grid.fit(X_full)
iso_forest = iso_grid.best_estimator_
print(f"Best Isolation Forest params: {iso_grid.best_params_}")

iso_scores = iso_forest.decision_function(X_full)  # Negative = more anomalous
iso_predictions = iso_forest.predict(X_full)  # -1 = anomaly
df_orig['iso_anomaly_score'] = iso_scores
df_orig['iso_anomaly'] = iso_predictions

# Isolation Forest alerts
alerts_iso = df_orig[df_orig['iso_anomaly'] == -1][['patient_id', 'iso_anomaly_score'] + FEATURES].copy()
alerts_iso['model_id'] = 1
alerts_iso['details'] = alerts_iso.apply(
    lambda row: json.dumps({
        'features': list(get_anomalous_features(row, feature_means, feature_stds).keys()),
        'values': get_anomalous_features(row, feature_means, feature_stds)
    }),
    axis=1
)
alerts_iso = alerts_iso.rename(columns={'iso_anomaly_score': 'anomaly_score'})
alerts_iso = alerts_iso[['patient_id', 'model_id', 'anomaly_score', 'details']]
insert_alerts_without_duplicates(alerts_iso)

# Step 2: Train Dense Autoencoder with early stopping
autoencoder = Sequential([
    Dense(32, activation='relu', input_shape=(len(FEATURES),)),
    Dense(16, activation='relu'),
    Dense(32, activation='relu'),
    Dense(len(FEATURES), activation='linear')
])
autoencoder.compile(optimizer='adam', loss='mse')
early_stop = EarlyStopping(monitor='val_loss', patience=5, restore_best_weights=True)
autoencoder.fit(X_full, X_full, epochs=100, batch_size=32, validation_split=0.2, callbacks=[early_stop], verbose=1)

reconstructions = autoencoder.predict(X_full)
mse = np.mean(np.square(X_full - reconstructions), axis=1)
df_orig['ae_anomaly_score'] = mse
threshold = np.percentile(mse, 90)  # Top 10% anomalies
df_orig['ae_anomaly'] = (mse > threshold).astype(int)

# Autoencoder alerts
alerts_ae = df_orig[df_orig['ae_anomaly'] == 1][['patient_id', 'ae_anomaly_score'] + FEATURES].copy()
alerts_ae['model_id'] = 2
alerts_ae['details'] = alerts_ae.apply(
    lambda row: json.dumps({
        'features': list(get_anomalous_features(row, feature_means, feature_stds).keys()),
        'values': get_anomalous_features(row, feature_means, feature_stds)
    }),
    axis=1
)
alerts_ae = alerts_ae.rename(columns={'ae_anomaly_score': 'anomaly_score'})
alerts_ae = alerts_ae[['patient_id', 'model_id', 'anomaly_score', 'details']]
insert_alerts_without_duplicates(alerts_ae)

# Step 3: Train XGBoost Classifier with optimization
xgb_params = {
    'n_estimators': [50, 100],
    'max_depth': [3, 5],
    'learning_rate': [0.01, 0.1]
}
xgb_grid = GridSearchCV(XGBClassifier(use_label_encoder=False, eval_metric='logloss', random_state=42), xgb_params, cv=3, scoring='roc_auc')
xgb_grid.fit(X_train, y_train)
xgb = xgb_grid.best_estimator_
print(f"Best XGBoost params: {xgb_grid.best_params_}")

xgb_test_probs = xgb.predict_proba(X_test)[:, 1]
xgb_test_preds = xgb.predict(X_test)

#Full dataset to test xgb boost
X_full_sup = pd.read_csv(f'{PREPROCESS_DIR}/X_full_sup_2.csv')  # should have 368 rows
# For alerts, predict on full data
xgb_full_probs = xgb.predict_proba(X_full_sup)[:, 1]
df_orig['xgb_anomaly_score'] = xgb_full_probs
df_orig['xgb_anomaly'] = (xgb_full_probs > 0.5).astype(int)  # Assuming threshold 0.5 for anomaly

# XGBoost alerts
alerts_xgb = df_orig[df_orig['xgb_anomaly'] == 1][['patient_id', 'xgb_anomaly_score'] + FEATURES].copy()
alerts_xgb['model_id'] = 3
alerts_xgb['details'] = alerts_xgb.apply(
    lambda row: json.dumps({
        'features': list(get_anomalous_features(row, feature_means, feature_stds).keys()),
        'values': get_anomalous_features(row, feature_means, feature_stds)
    }),
    axis=1
)
alerts_xgb = alerts_xgb.rename(columns={'xgb_anomaly_score': 'anomaly_score'})
alerts_xgb = alerts_xgb[['patient_id', 'model_id', 'anomaly_score', 'details']]
insert_alerts_without_duplicates(alerts_xgb)

# Step 4: Evaluate and Show Performance
# Unsupervised
print(f"Isolation Forest anomalies: {sum(df_orig['iso_anomaly'] == -1)}/{len(df_orig)}")
print(f"Autoencoder anomalies: {sum(df_orig['ae_anomaly'] == 1)}/{len(df_orig)}")
print(f"XGBoost anomalies (on full data): {sum(df_orig['xgb_anomaly'] == 1)}/{len(df_orig)}")

# Supervised (XGBoost)
roc = roc_auc_score(y_test, xgb_test_probs)
prec = precision_score(y_test, xgb_test_preds)
rec = recall_score(y_test, xgb_test_preds)
print(f"XGBoost Test ROC-AUC: {roc:.3f}")
print(f"XGBoost Test Precision: {prec:.3f}")
print(f"XGBoost Test Recall: {rec:.3f}")

# For unsupervised, since no labels, show anomaly rate or other metrics if labels available
# Assuming y_full exists; but since not, skip quantitative for them

# Visualize
plt.figure(figsize=(10, 6))
plt.scatter(df_orig['bp'], df_orig['c_p_k'], c=df_orig['iso_anomaly'], cmap='coolwarm', alpha=0.6)
plt.xlabel('Blood Pressure')
plt.ylabel('CPK')
plt.title('Isolation Forest: Anomalies in Vitals')
plt.colorbar(label='Anomaly (-1) vs Normal (1)')
plt.savefig(f'{BASE_PATH.as_posix()}/iso_anomaly_plot_2.png')
plt.close()

# Model metrics mapping (expanded)
model_metrics = {
    1: {'anomalies': int(sum(df_orig['iso_anomaly'] == -1)), 'best_params': iso_grid.best_params_},
    2: {'anomalies': int(sum(df_orig['ae_anomaly'] == 1)), 'epochs_trained': len(autoencoder.history.history['loss'])},
    3: {'roc_auc': float(roc), 'precision': float(prec), 'recall': float(rec), 'best_params': xgb_grid.best_params_}
}

# Update each model_id's metrics
with engine.connect() as conn:
    for model_id, metrics in model_metrics.items():
        conn.execute(
            text("UPDATE model_registry SET metrics = :metrics WHERE model_id = :model_id"),
            {"metrics": json.dumps(metrics), "model_id": model_id}
        )
    conn.commit()

# Save models to disk with consistent paths
joblib.dump(iso_forest, f'{MODEL_DIR}/iso_forest_2.pkl')
autoencoder.save(f'{MODEL_DIR}/autoencoder_2.h5')
joblib.dump(xgb, f'{MODEL_DIR}/xgb_2.pkl')
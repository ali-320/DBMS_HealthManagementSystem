import os
import pandas as pd
from sqlalchemy import create_engine
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.impute import SimpleImputer
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.model_selection import train_test_split

# ====== STEP 1: CONFIGURATION ======
# Set these in your environment (see .env.example). Do not hard-code passwords.
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD")
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_NAME = os.getenv("DB_NAME", "ai_health_prototype_2")
if not DB_PASSWORD:
    raise SystemExit("DB_PASSWORD is not set. Export it or load .env before running this script.")

TABLE_COLUMNS = {
    "heart_data": ["patient_id"],  # Main table
    "heart_data_demographics": ["age", "gender", "age_group", "locality", "marital_status", "life_style", "sleep"],
    "heart_data_medical_history": ["category", "depression", "hyperlipi", "smoking", "family_history", "f_history", "diabetes", "htn", "allergies", "hypersensitivity"],
    "heart_data_lab_results": ["bp", "thrombolysis", "bgr", "b_urea", "s_cr", "s_sodium", "s_potassium", "s_chloride", "c_p_k", "ck_mb", "esr", "wbc", "rbc", "hemoglobin", "p_c_v", "m_c_v", "m_c_h", "m_c_h_c", "platelet_count", "neutrophil", "lympho", "monocyte", "eosino"],
    "heart_data_diagnostics": ["others", "co", "diagnosis"],
    "heart_data_tests": ["cp", "trestbps", "chol", "fbs", "restecg", "thalach", "exang", "oldpeak", "slope", "ca", "thal", "num"],
    "heart_data_allergy": ["sk", "sk_react", "reaction"],
    "heart_data_outcomes": ["mortality", "follow_up"]
}

# ====== STEP 2: CREATE ENGINE ======
engine = create_engine(f'mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}/{DB_NAME}')

# ====== STEP 3: BUILD QUERY DYNAMICALLY ======
select_parts = ["hd.data_id", "hd.patient_id"]
joins = []
alias_counter = 1

for table, cols in TABLE_COLUMNS.items():
    alias = f"t{alias_counter}"
    if table == "heart_data":
        alias_counter += 1
        continue  # already handled
    col_list = ", ".join([f"{alias}.{col}" for col in cols])
    select_parts.append(col_list)
    joins.append(f"LEFT JOIN {table} {alias} ON hd.data_id = {alias}.data_id")
    alias_counter += 1

query = f"""
SELECT {", ".join(select_parts)}
FROM heart_data hd
{" ".join(joins)}
"""

# ====== STEP 4: LOAD DATA ======
df = pd.read_sql(query, engine)

# ====== STEP 5: DEFINE FEATURES ======
unsupervised_features = [
    'bp', 'thrombolysis', 'trestbps', 'c_p_k', 'ck_mb', 's_cr', 's_sodium', 'platelet_count',
    'bgr', 'b_urea', 's_potassium', 's_chloride', 'esr', 'wbc', 'rbc', 'hemoglobin', 'p_c_v',
    'm_c_v', 'm_c_h', 'm_c_h_c', 'neutrophil', 'lympho', 'monocyte', 'eosino',
    'cp', 'chol', 'fbs', 'restecg', 'thalach', 'exang', 'oldpeak', 'slope', 'ca', 'thal', 'num',
    'sk', 'reaction', 'follow_up'
]

supervised_features = unsupervised_features + [
    'age', 'gender', 'diabetes', 'smoking', 'htn',
    'marital_status', 'hyperlipi', 'depression',
    'category', 'hypersensitivity', 'f_history'
]

# ====== STEP 6: SPLIT FOR UNSUPERVISED ======
df_unsupervised = df[['data_id', 'patient_id'] + unsupervised_features].copy()
df_supervised = df[['data_id', 'patient_id'] + supervised_features + ['mortality']].copy()
X_sup = df_supervised[supervised_features]
y_sup = df_supervised['mortality']

# ====== STEP 7: PREPROCESS ======
unsupervised_pipeline = Pipeline([
    ('imputer', SimpleImputer(strategy='median')),
    ('scaler', StandardScaler())
])
X_unsupervised = unsupervised_pipeline.fit_transform(df_unsupervised[unsupervised_features])

numeric_features = [
    'bp', 'trestbps', 'c_p_k', 'ck_mb', 's_cr', 's_sodium', 'platelet_count',
    'bgr', 'b_urea', 's_potassium', 's_chloride', 'esr', 'wbc', 'rbc', 'hemoglobin', 'p_c_v',
    'm_c_v', 'm_c_h', 'm_c_h_c', 'neutrophil', 'lympho', 'monocyte', 'eosino',
    'cp', 'chol', 'fbs', 'restecg', 'thalach', 'exang', 'oldpeak',
    'slope', 'ca', 'thal', 'num', 'sk', 'reaction', 'follow_up',
    'age', 'diabetes', 'f_history'
]

categorical_features = [
    'gender', 'smoking', 'htn', 'marital_status', 'hyperlipi', 'depression',
    'category', 'hypersensitivity'
]

preprocessor = ColumnTransformer(
    transformers=[
        ('num', Pipeline([('imputer', SimpleImputer(strategy='median')), ('scaler', StandardScaler())]), numeric_features),
        ('cat', Pipeline([('imputer', SimpleImputer(strategy='most_frequent')), ('encoder', OneHotEncoder(handle_unknown='ignore'))]), categorical_features)
    ]
)

X_sup_preprocessed = preprocessor.fit_transform(X_sup)

# ====== STEP 8: TRAIN/TEST SPLIT ======
X_train, X_test, y_train, y_test = train_test_split(
    X_sup_preprocessed, y_sup, test_size=0.2, stratify=y_sup, random_state=42
)

# ====== STEP 9: SAVE ======
pd.DataFrame(X_unsupervised, columns=unsupervised_features).to_csv('./Pre_Process/prepared_unsupervised_2.csv', index=False)
pd.DataFrame(X_train).to_csv('./Pre_Process/X_train_sup_2.csv', index=False)
y_train.to_csv('./Pre_Process/y_train_sup_2.csv', index=False)
pd.DataFrame(X_test).to_csv('./Pre_Process/X_test_2.csv', index=False)
y_test.to_csv('./Pre_Process/y_test_2.csv', index=False)

print(f"✅ Unsupervised shape: {X_unsupervised.shape}")
print(f"✅ Supervised train shape: {X_train.shape}, target: {y_train.shape}")

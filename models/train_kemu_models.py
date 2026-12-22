"""Train local anomaly models on the KEMU heart-failure data.

Run from the project root:
    .venv-win/Scripts/python.exe models/train_kemu_models.py

Outputs go to models/kemu/. The mortality column is used only for a weak
validation check, never as a model input.
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.impute import SimpleImputer
from sklearn.metrics import precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "datasets" / "kemu" / "Dataset-Heart-Failure-Prediction-in-Punjab-Pakistan.csv"
OUT_DIR = ROOT / "models" / "kemu"

# Output feature name -> source column in the KEMU heart-failure CSV.
# Only measurements available at record time are used. Outcomes, treatment,
# and text diagnosis columns are excluded.
COLUMN_MAP = {
    "age": "Age",
    "male": "Gender",
    "bp": "BP",
    "trestbps": "trestbps",
    "thalach": "thalach",
    "oldpeak": "oldpeak",
    "bgr": "BGR",
    "b_urea": "B.Urea",
    "s_cr": "S.Cr",
    "s_sodium": "S.Sodium",
    "s_potassium": "S.Potassium",
    "s_chloride": "S.Chloride",
    "c_p_k": "C.P.K",
    "ck_mb": "CK.MB",
    "esr": "ESR",
    "wbc": "WBC",
    "rbc": "RBC",
    "hemoglobin": "Hemoglobin",
    "p_c_v": "P.C.V",
    "m_c_v": "M.C.V",
    "m_c_h": "M.C.H",
    "m_c_h_c": "M.C.H.C",
    "platelet_count": "PLATELET_COUNT",
    "neutrophil": "NEUTROPHIL",
    "lympho": "LYMPHO",
    "monocyte": "MONOCYTE",
    "eosino": "EOSINO",
    "chol": "chol",
    "fbs": "fbs",
    "cp": "cp",
    "restecg": "restecg",
    "exang": "exang",
    "slope": "slope",
    "ca": "ca",
    "thal": "thal",
}

CONTAMINATION = 0.05
AE_PERCENTILE = 95


def average_path_length(n_samples):
    """Match sklearn's _average_path_length for isolation trees."""
    n = np.asarray(n_samples, dtype=float)
    result = np.zeros_like(n)
    result[n == 2] = 1.0
    mask = n > 2
    result[mask] = (
        2.0 * (np.log(n[mask] - 1.0) + np.euler_gamma)
        - 2.0 * (n[mask] - 1.0) / n[mask]
    )
    return result


def build_model_export(iso_bundle: dict, ae_bundle: dict) -> dict:
    """Convert the fitted sklearn models to plain JSON for the Next.js server."""
    preprocessor = iso_bundle["preprocessor"]
    imputer = preprocessor.named_steps["imputer"]
    scaler = preprocessor.named_steps["scaler"]
    iso = iso_bundle["model"]
    autoencoder = ae_bundle["model"]

    trees = []
    for estimator in iso.estimators_:
        tree = estimator.tree_
        left = tree.children_left
        right = tree.children_right
        node_depths = tree.compute_node_depths()
        avg_paths = average_path_length(tree.n_node_samples)
        leaf_term = [
            float(node_depths[i] + avg_paths[i] - 1.0) if left[i] == -1 else 0.0
            for i in range(tree.node_count)
        ]
        trees.append(
            {
                "feature": [int(v) for v in tree.feature],
                "threshold": [float(v) for v in tree.threshold],
                "left": [int(v) for v in left],
                "right": [int(v) for v in right],
                "leaf_term": leaf_term,
            }
        )

    max_samples = int(iso._max_samples)
    return {
        "format": "pms-kemu-models-v1",
        "feature_names": iso_bundle["feature_names"],
        "preprocessing": {
            "median": [float(v) for v in imputer.statistics_],
            "mean": [float(v) for v in scaler.mean_],
            "scale": [float(v) for v in scaler.scale_],
        },
        "isolation_forest": {
            "n_estimators": len(trees),
            "max_samples": max_samples,
            "average_path_length_max_samples": float(average_path_length([max_samples])[0]),
            # Raw isolation score threshold. A row is flagged when raw > threshold.
            "threshold": float(-iso.offset_),
            "trees": trees,
        },
        "autoencoder": {
            "hidden_layers": list(autoencoder.hidden_layer_sizes),
            "activation": "relu",
            "output_activation": autoencoder.out_activation_,
            "layers": [
                {
                    "weights": np.asarray(weights, dtype=float).tolist(),
                    "bias": np.asarray(bias, dtype=float).tolist(),
                }
                for weights, bias in zip(autoencoder.coefs_, autoencoder.intercepts_)
            ],
            "threshold": float(ae_bundle["threshold"]),
        },
    }


def load_features() -> tuple[pd.DataFrame, pd.Series]:
    df = pd.read_csv(DATA_FILE)
    features = pd.DataFrame(index=df.index)
    for name, column in COLUMN_MAP.items():
        series = df[column]
        if name == "male":
            features[name] = series.astype(str).str.strip().str.lower().eq("male").astype(float)
        else:
            features[name] = pd.to_numeric(series, errors="coerce")
    labels = pd.to_numeric(df["Mortality"], errors="coerce").fillna(0).astype(int)
    return features, labels


def make_preprocessor() -> Pipeline:
    return Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )


def main() -> None:
    if not DATA_FILE.exists():
        raise SystemExit(f"Missing dataset: {DATA_FILE}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    features, mortality = load_features()
    feature_names = list(features.columns)

    X_train, X_test, y_train, y_test = train_test_split(
        features, mortality, test_size=0.2, random_state=42, stratify=mortality
    )
    preprocessor = make_preprocessor()
    X_train_scaled = preprocessor.fit_transform(X_train)
    X_test_scaled = preprocessor.transform(X_test)

    # 1) Isolation Forest
    iso = IsolationForest(
        n_estimators=200,
        contamination=CONTAMINATION,
        random_state=42,
        n_jobs=-1,
    )
    iso.fit(X_train_scaled)
    iso_test_anomalies = iso.predict(X_test_scaled) == -1
    iso_test_scores = -iso.decision_function(X_test_scaled)  # higher = more anomalous
    iso_auc = float(roc_auc_score(y_test, iso_test_scores))
    iso_precision = float(precision_score(y_test, iso_test_anomalies, zero_division=0))
    iso_recall = float(recall_score(y_test, iso_test_anomalies, zero_division=0))

    # 2) Dense Autoencoder (small bottleneck for 368 rows)
    autoencoder = MLPRegressor(
        hidden_layer_sizes=(24, 12),
        activation="relu",
        solver="adam",
        alpha=0.01,
        learning_rate_init=0.001,
        max_iter=1000,
        early_stopping=True,
        validation_fraction=0.1,
        n_iter_no_change=30,
        random_state=42,
    )
    autoencoder.fit(X_train_scaled, X_train_scaled)
    train_mse = np.mean((X_train_scaled - autoencoder.predict(X_train_scaled)) ** 2, axis=1)
    test_mse = np.mean((X_test_scaled - autoencoder.predict(X_test_scaled)) ** 2, axis=1)
    ae_threshold = float(np.percentile(train_mse, AE_PERCENTILE))
    ae_test_anomalies = test_mse > ae_threshold
    ae_auc = float(roc_auc_score(y_test, test_mse))
    ae_precision = float(precision_score(y_test, ae_test_anomalies, zero_division=0))
    ae_recall = float(recall_score(y_test, ae_test_anomalies, zero_division=0))

    # Refit the preprocessor and models on all rows for the saved artifacts.
    final_preprocessor = make_preprocessor()
    X_all_scaled = final_preprocessor.fit_transform(features)

    final_iso = IsolationForest(
        n_estimators=200,
        contamination=CONTAMINATION,
        random_state=42,
        n_jobs=-1,
    )
    final_iso.fit(X_all_scaled)
    iso_all_anomalies = int((final_iso.predict(X_all_scaled) == -1).sum())

    final_ae = MLPRegressor(
        hidden_layer_sizes=(24, 12),
        activation="relu",
        solver="adam",
        alpha=0.01,
        learning_rate_init=0.001,
        max_iter=1000,
        early_stopping=True,
        validation_fraction=0.1,
        n_iter_no_change=30,
        random_state=42,
    )
    final_ae.fit(X_all_scaled, X_all_scaled)
    all_mse = np.mean((X_all_scaled - final_ae.predict(X_all_scaled)) ** 2, axis=1)
    final_ae_threshold = float(np.percentile(all_mse, AE_PERCENTILE))
    ae_all_anomalies = int((all_mse > final_ae_threshold).sum())

    metadata = {
        "dataset": str(DATA_FILE.relative_to(ROOT)).replace("\\", "/"),
        "rows": int(len(features)),
        "feature_names": feature_names,
        "column_map": COLUMN_MAP,
        "features_used_for_training": len(feature_names),
        "excluded": [
            "Mortality",
            "Follow.Up",
            "num",
            "Thrombolysis",
            "Reaction",
            "SK",
            "SK.React",
            "Diagnosis",
            "Others",
            "CO",
            "Allergies",
            "Hypersensitivity",
        ],
    }

    iso_bundle = {
        "model_type": "IsolationForest",
        "preprocessor": final_preprocessor,
        "model": final_iso,
        "feature_names": feature_names,
        "column_map": COLUMN_MAP,
        "contamination": CONTAMINATION,
        "metadata": metadata,
    }
    ae_bundle = {
        "model_type": "DenseAutoencoder",
        "preprocessor": final_preprocessor,
        "model": final_ae,
        "feature_names": feature_names,
        "column_map": COLUMN_MAP,
        "threshold": final_ae_threshold,
        "metadata": metadata,
    }
    joblib.dump(iso_bundle, OUT_DIR / "iso_forest.joblib")
    joblib.dump(ae_bundle, OUT_DIR / "autoencoder.joblib")

    # Plain JSON model used by the Next.js API (no Python needed at runtime).
    model_export = build_model_export(iso_bundle, ae_bundle)
    (OUT_DIR / "model_export.json").write_text(
        json.dumps(model_export, separators=(",", ":")), encoding="utf-8"
    )

    metrics = {
        "dataset": metadata["dataset"],
        "rows": metadata["rows"],
        "feature_count": len(feature_names),
        "validation_label": "Mortality (used only for weak validation, not as input)",
        "label_rate": float(mortality.mean()),
        "holdout_rows": int(len(X_test)),
        "holdout_mortality_rate": float(y_test.mean()),
        "isolation_forest": {
            "contamination": CONTAMINATION,
            "holdout_anomaly_rate": float(iso_test_anomalies.mean()),
            "holdout_roc_auc_vs_mortality": round(iso_auc, 4),
            "holdout_precision_vs_mortality": round(iso_precision, 4),
            "holdout_recall_vs_mortality": round(iso_recall, 4),
            "all_rows_flagged": iso_all_anomalies,
            "all_rows_flagged_rate": round(iso_all_anomalies / len(features), 4),
        },
        "autoencoder": {
            "hidden_layers": [24, 12],
            "epochs_run": int(final_ae.n_iter_),
            "threshold": round(final_ae_threshold, 6),
            "threshold_percentile": AE_PERCENTILE,
            "holdout_anomaly_rate": float(ae_test_anomalies.mean()),
            "holdout_roc_auc_vs_mortality": round(ae_auc, 4),
            "holdout_precision_vs_mortality": round(ae_precision, 4),
            "holdout_recall_vs_mortality": round(ae_recall, 4),
            "all_rows_flagged": ae_all_anomalies,
            "all_rows_flagged_rate": round(ae_all_anomalies / len(features), 4),
        },
        "note": "Mortality is not a true anomaly label. Treat these scores as sanity checks only. Retrain when more normal patient data is available.",
    }
    (OUT_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()

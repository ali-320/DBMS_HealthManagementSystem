import os
import pandas as pd
import mysql.connector
from mysql.connector import Error

# ====== CONFIGURATION ======
# Set these in your environment (see .env.example). Do not hard-code passwords.
CSV_FILE_PATH = "./HF_data/Pak_Fais_HeartData.csv"
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD")
DB_NAME = os.getenv("DB_NAME", "ai_health_prototype_2")
if not DB_PASSWORD:
    raise SystemExit("DB_PASSWORD is not set. Export it or load .env before running this script.")

# ====== STEP 1: Read CSV ======
df = pd.read_csv(CSV_FILE_PATH)

# Rename columns to match MySQL schema
rename_map = {
    "_id": "patient_id",
    "BP" : "bp",
    "Thrombolysis": "thrombolysis",
    "BGR": "bgr",
    "ESR" : "esr",
    "WBC" : "wbc",
    "RBC" : "rbc",
    "Hemoglobin" : "hemoglobin",
    "Age": "age",
    "Sleep" : "sleep",
    "Others" : "others",
    "Category" : "category",
    "Depression" : "depression",
    "Hyperlipi" : "hyperlipi",
    "Smoking" : "smoking",
    "Diabetes" : "diabetes",
    "HTN" : "htn",
    "Allergies" : "allergies",
    "Age.Group": "age_group",
    "Gender": "gender",
    "Locality": "locality",
    "Marital status": "marital_status",
    "Life.Style": "life_style",
    "Family.History": "family_history",
    "F.History": "f_history",
    "B.Urea": "b_urea",
    "S.Cr": "s_cr",
    "S.Sodium": "s_sodium",
    "S.Potassium": "s_potassium",
    "S.Chloride": "s_chloride",
    "C.P.K": "c_p_k",
    "CK.MB": "ck_mb",
    "P.C.V": "p_c_v",
    "M.C.V": "m_c_v",
    "M.C.H": "m_c_h",
    "M.C.H.C": "m_c_h_c",
    "PLATELET_COUNT": "platelet_count",
    "NEUTROPHIL": "neutrophil",
    "LYMPHO": "lympho",
    "MONOCYTE": "monocyte",
    "EOSINO": "eosino",
    "CO": "co",
    "Diagnosis": "diagnosis",
    "Hypersensitivity": "hypersensitivity",
    "SK": "sk",
    "SK.React": "sk_react",
    "Reaction": "reaction",
    "Mortality": "mortality",
    "Follow.Up": "follow_up"
}
df.rename(columns=rename_map, inplace=True)

# ====== STEP 2: Table groups ======
# These dicts map your smaller tables to their columns
TABLE_COLUMNS = {
    "heart_data": ["patient_id"],  # Main table to generate data_id
    "heart_data_demographics": ["data_id", "age", "gender", "age_group", "locality", "marital_status", "life_style", "sleep"],
    "heart_data_medical_history": ["data_id", "category", "depression", "hyperlipi", "smoking", "family_history", "f_history", "diabetes", "htn", "allergies", "hypersensitivity"],
    "heart_data_lab_results": ["data_id", "bp", "thrombolysis", "bgr", "b_urea", "s_cr", "s_sodium", "s_potassium", "s_chloride", "c_p_k", "ck_mb", "esr", "wbc", "rbc", "hemoglobin", "p_c_v", "m_c_v", "m_c_h", "m_c_h_c", "platelet_count", "neutrophil", "lympho", "monocyte", "eosino"],
    "heart_data_diagnostics": ["data_id", "others", "co", "diagnosis"],
    "heart_data_tests": ["data_id", "cp", "trestbps", "chol", "fbs", "restecg", "thalach", "exang", "oldpeak", "slope", "ca", "thal", "num"],
    "heart_data_allergy": ["data_id", "sk", "sk_react", "reaction"],
    "heart_data_outcomes": ["data_id", "mortality", "follow_up"]
}

# ====== STEP 3: Connect & Insert ======
try:
    connection = mysql.connector.connect(
        host=DB_HOST,
        user=DB_USER,
        password=DB_PASSWORD,
        database=DB_NAME
    )

    if connection.is_connected():
        print("✅ Connected to MySQL")

        cursor = connection.cursor()

        for _, row in df.iterrows():
            # Insert into master table (only patient_id)
            master_sql = "INSERT INTO heart_data (patient_id) VALUES (%s)"
            cursor.execute(master_sql, (row["patient_id"],))
            data_id = cursor.lastrowid  # get new data_id

            # Insert into each smaller table
            for table, cols in TABLE_COLUMNS.items():
                if table == "heart_data":
                    continue  # already inserted
                values = [data_id] + [row.get(col) for col in cols if col != "data_id"]
                placeholders = ", ".join(["%s"] * len(cols))
                col_names = ", ".join(cols)
                sql = f"INSERT INTO {table} ({col_names}) VALUES ({placeholders})"
                cursor.execute(sql, values)

        connection.commit()
        print(f"✅ Inserted {len(df)} rows across all tables.")

except Error as e:
    print(f"❌ Error: {e}")

finally:
    if connection.is_connected():
        cursor.close()
        connection.close()
        print("🔌 MySQL connection closed")

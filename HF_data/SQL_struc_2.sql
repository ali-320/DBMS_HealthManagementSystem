-- ===========================================
-- Database: AI Health Prototype
-- Author: Ali (NUST) - Optimized by GPT-5
-- Purpose: Store heart health patient data 
--          for AI model training & anomaly detection
-- ===========================================

CREATE DATABASE IF NOT EXISTS ai_health_prototype_2;
USE ai_health_prototype_2;

-- ========================
-- Table: patients
-- Core patient identifiers
-- ========================
CREATE TABLE patients (
	patient_id INT PRIMARY KEY,        -- Use CSV "_id" here (external system ID)
	p_name VARCHAR(100) NOT NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ========================
-- Table: heart_data
-- Detailed medical & lab info
-- ========================
CREATE TABLE heart_data (
    data_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id INT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES patients(patient_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE heart_data_demographics (
    data_id BIGINT NOT NULL,
    age INT,
    gender ENUM('Male', 'Female', 'Other', 'Unknown') DEFAULT 'Unknown',
    age_group VARCHAR(50),
    locality VARCHAR(255),
    marital_status ENUM('Single', 'Married', 'Divorced', 'Widowed', 'Unknown') DEFAULT 'Unknown',
    life_style TEXT,
    sleep VARCHAR(50),
    PRIMARY KEY (data_id),
    FOREIGN KEY (data_id) REFERENCES heart_data(data_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE heart_data_medical_history (
    data_id BIGINT NOT NULL,
    category VARCHAR(255),
    depression VARCHAR(50),
    hyperlipi VARCHAR(50),
    smoking ENUM('Yes', 'No', 'Former', 'Unknown') DEFAULT 'Unknown',
    family_history TEXT,
    f_history DECIMAL(5,2),
    diabetes DECIMAL(5,2),
    htn VARCHAR(50),
    allergies VARCHAR(255),
    hypersensitivity VARCHAR(255),
    PRIMARY KEY (data_id),
    FOREIGN KEY (data_id) REFERENCES heart_data(data_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE heart_data_lab_results (
    data_id BIGINT NOT NULL,
    bp DECIMAL(6,2),
    thrombolysis DECIMAL(6,2),
    bgr DECIMAL(6,2),
    b_urea DECIMAL(6,2),
    s_cr DECIMAL(6,2),
    s_sodium DECIMAL(6,2),
    s_potassium DECIMAL(6,2),
    s_chloride DECIMAL(6,2),
    c_p_k DECIMAL(6,2),
    ck_mb DECIMAL(6,2),
    esr DECIMAL(6,2),
    wbc DECIMAL(8,2),
    rbc DECIMAL(8,2),
    hemoglobin DECIMAL(5,2),
    p_c_v DECIMAL(5,2),
    m_c_v DECIMAL(5,2),
    m_c_h DECIMAL(5,2),
    m_c_h_c DECIMAL(5,2),
    platelet_count DECIMAL(10,2),
    neutrophil DECIMAL(5,2),
    lympho DECIMAL(5,2),
    monocyte DECIMAL(5,2),
    eosino DECIMAL(5,2),
    PRIMARY KEY (data_id),
    FOREIGN KEY (data_id) REFERENCES heart_data(data_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE heart_data_diagnostics (
    data_id BIGINT NOT NULL,
    others TEXT,
    co TEXT,
    diagnosis TEXT,
    PRIMARY KEY (data_id),
    FOREIGN KEY (data_id) REFERENCES heart_data(data_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE heart_data_tests (
    data_id BIGINT NOT NULL,
    cp DECIMAL(5,2),
    trestbps DECIMAL(6,2),
    chol DECIMAL(6,2),
    fbs DECIMAL(5,2),
    restecg DECIMAL(5,2),
    thalach DECIMAL(5,2),
    exang DECIMAL(5,2),
    oldpeak DECIMAL(5,2),
    slope DECIMAL(5,2),
    ca DECIMAL(5,2),
    thal DECIMAL(5,2),
    num DECIMAL(5,2),
    PRIMARY KEY (data_id),
    FOREIGN KEY (data_id) REFERENCES heart_data(data_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE heart_data_allergy (
    data_id BIGINT NOT NULL,
    sk DECIMAL(5,2),
    sk_react VARCHAR(255),
    reaction DECIMAL(5,2),
    PRIMARY KEY (data_id),
    FOREIGN KEY (data_id) REFERENCES heart_data(data_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE heart_data_outcomes (
    data_id BIGINT NOT NULL,
    mortality DECIMAL(5,2),
    follow_up DECIMAL(5,2),
    PRIMARY KEY (data_id),
    FOREIGN KEY (data_id) REFERENCES heart_data(data_id) ON DELETE CASCADE
) ENGINE=InnoDB;


-- ========================
-- Table: model_registry
-- Tracks ML models for reproducibility
-- ========================
CREATE TABLE model_registry (
    model_id INT PRIMARY KEY,
    model_name VARCHAR(100) NOT NULL,
    version VARCHAR(50) NOT NULL,
    artifact_path VARCHAR(255) NOT NULL, -- Path to saved model file
    metrics JSON,                        -- Training/testing metrics
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;


-- ========================
-- Table: anomaly_alerts
-- Stores AI-detected anomalies
-- ========================
CREATE TABLE anomaly_alerts (
    alert_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id INT NOT NULL,
    model_id INT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    anomaly_score DECIMAL(6,3),
    details JSON, -- Additional anomaly metadata
    acknowledged TINYINT(1) DEFAULT 0,
    FOREIGN KEY (patient_id) REFERENCES patients(patient_id) ON DELETE CASCADE,
    FOREIGN KEY (model_id) REFERENCES model_registry(model_id) ON DELETE CASCADE
) ENGINE=InnoDB;  # exact tabl

CREATE INDEX idx_anomaly_patient_id ON anomaly_alerts(patient_id);
CREATE INDEX idx_anomaly_model_id ON anomaly_alerts(model_id);

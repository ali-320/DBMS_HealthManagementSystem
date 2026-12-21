-- ===========================================
-- Database: pms_iot (Patient Management System + IoT vitals)
-- Purpose: Patients, wearable ECG/SpO2 devices, live vital readings,
--          48-point ECG waveform windows, alerts, and clinical records.
-- Run this file in MySQL Workbench or with:
--   mysql -u root -p < HF_data/pms_schema.sql
-- ===========================================

CREATE DATABASE IF NOT EXISTS pms_iot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE pms_iot;

-- ========================
-- Table: patients
-- ========================
CREATE TABLE IF NOT EXISTS patients (
    patient_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    age INT NULL,
    gender ENUM('Male', 'Female', 'Other') NULL,
    phone VARCHAR(30) NULL,
    blood_group VARCHAR(5) NULL,
    address VARCHAR(255) NULL,
    medical_notes TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ========================
-- Table: devices
-- One device can be assigned to one patient at a time.
-- ========================
CREATE TABLE IF NOT EXISTS devices (
    device_id VARCHAR(64) PRIMARY KEY,
    device_name VARCHAR(100) NULL,
    patient_id INT NULL,
    status ENUM('online', 'offline') NOT NULL DEFAULT 'offline',
    last_seen DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_devices_patient FOREIGN KEY (patient_id)
        REFERENCES patients(patient_id) ON DELETE SET NULL,
    INDEX idx_devices_patient (patient_id)
) ENGINE=InnoDB;

-- ========================
-- Table: vital_readings
-- One row per packet from the IoT device.
-- ========================
CREATE TABLE IF NOT EXISTS vital_readings (
    reading_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id INT NOT NULL,
    device_id VARCHAR(64) NOT NULL,
    recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    heart_rate_bpm DECIMAL(6,2) NULL,           -- Instant BPM (Pan-Tompkins R-peak)
    rr_interval_ms DECIMAL(7,2) NULL,           -- R-R interval in milliseconds
    spo2 DECIMAL(5,2) NULL,                     -- Blood oxygen saturation (%)
    pulse_rate_bpm DECIMAL(6,2) NULL,           -- Optical pulse rate (BPM)
    perfusion_index DECIMAL(6,3) NULL,          -- Perfusion Index (PI %)
    rhythm_class VARCHAR(50) NULL,              -- e.g. Normal Sinus Rhythm / Arrhythmia
    signal_quality_index DECIMAL(5,2) NULL,     -- ECG Signal Quality Index (0-100)
    leads_off TINYINT(1) NOT NULL DEFAULT 0,    -- 1 = chest electrodes detached
    finger_detected TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_readings_patient FOREIGN KEY (patient_id)
        REFERENCES patients(patient_id) ON DELETE CASCADE,
    CONSTRAINT fk_readings_device FOREIGN KEY (device_id)
        REFERENCES devices(device_id) ON DELETE CASCADE,
    INDEX idx_readings_patient_time (patient_id, recorded_at),
    INDEX idx_readings_device_time (device_id, recorded_at)
) ENGINE=InnoDB;

-- ========================
-- Table: ecg_waveforms
-- 48-point decimated waveform window for each reading.
-- The device samples at 250 Hz; samples are stored as a JSON array (millivolts).
-- ========================
CREATE TABLE IF NOT EXISTS ecg_waveforms (
    waveform_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    reading_id BIGINT NOT NULL,
    sample_rate_hz SMALLINT NOT NULL DEFAULT 250,
    samples_per_window SMALLINT NOT NULL DEFAULT 48,
    unit VARCHAR(16) NOT NULL DEFAULT 'mV',
    samples JSON NOT NULL,
    CONSTRAINT fk_waveform_reading FOREIGN KEY (reading_id)
        REFERENCES vital_readings(reading_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ========================
-- Table: alerts
-- Created by rule checks on each incoming reading.
-- ========================
CREATE TABLE IF NOT EXISTS alerts (
    alert_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id INT NOT NULL,
    reading_id BIGINT NULL,
    alert_type VARCHAR(50) NOT NULL,
    severity ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'medium',
    message VARCHAR(255) NOT NULL,
    details JSON NULL,
    acknowledged TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_alerts_patient FOREIGN KEY (patient_id)
        REFERENCES patients(patient_id) ON DELETE CASCADE,
    CONSTRAINT fk_alerts_reading FOREIGN KEY (reading_id)
        REFERENCES vital_readings(reading_id) ON DELETE SET NULL,
    INDEX idx_alerts_patient (patient_id),
    INDEX idx_alerts_acknowledged (acknowledged)
) ENGINE=InnoDB;

-- ========================
-- Table: clinical_records
-- Notes and records added by doctors.
-- ========================
CREATE TABLE IF NOT EXISTS clinical_records (
    record_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id INT NOT NULL,
    doctor_name VARCHAR(100) NULL,
    record_type VARCHAR(50) NOT NULL DEFAULT 'note',
    title VARCHAR(150) NOT NULL,
    notes TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_records_patient FOREIGN KEY (patient_id)
        REFERENCES patients(patient_id) ON DELETE CASCADE,
    INDEX idx_records_patient (patient_id)
) ENGINE=InnoDB;

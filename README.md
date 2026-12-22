# Patient Management System with IoT Monitoring

A patient management system (PMS) for doctors and clinic staff. It stores patients and
clinical records, receives live data from an IoT ECG/SpO2 monitor (ESP32), and creates
alerts when vitals are out of range. Data is saved in a local JSON file. No database is
needed.

## Features

- Add and search patients, view their profile and medical notes. Edit patient details in the patient modal.
- Add clinical records (notes, diagnoses, prescriptions, observations) by doctors as field/value pairs. Doctors can add custom fields, reuse saved fields, and remove saved fields.
- Receive ESP32-S3 packets over HTTP: `POST /api/v1/telemetry/request` (same packet as the firmware in `patient-tracker/`).
- Auto-add unknown devices and patients from the packet (match by `patient_code`, for example `PATIENT-8812`).
- Store vital readings, the 48-point 12-bit ADC ECG window, and firmware fields (task type, request ID, buffer count).
- Classify rhythm, SpO2 status, signal quality, and fused heart rate with the same rules as the tracker gateway.
- Automatic alerts from rules on each reading (see below).
- AI anomaly check from local models trained on the KEMU heart-failure dataset (Isolation Forest and Dense Autoencoder). The patient modal and device page show an AI card that analyzes the patient profile and clinical record fields, marks the result as flagged or normal, lists the fields used, and can add a flagged result to Alerts. The app reads `models/kemu/model_export.json`, so Python is not needed at runtime.
- Doctor dashboard tabs: Patients, Monitoring, Alerts, and Devices. Monitoring shows one card per ESP32 device (device name, patient name, live vitals). Click a card to open a device page with live vitals, ECG waveform, patient details, reading history, clinical records, and the AI anomaly check. Live data refreshes every 2 s.
- `POST /api/ingest` still accepts the older flat packet format.

## ESP32-S3 packet format

The firmware in `patient-tracker/remote-patient-management-system/firmware/esp32_gateway_client/`
sends this JSON every 500 ms:

```json
{
  "request_id": "REQ-1",
  "device_id": "ESP32S3-BED-04",
  "patient_id": "PATIENT-8812",
  "timestamp_ms": 12000,
  "task_type": "ECG_ANALYSIS",
  "t_device_ms": 4.23,
  "buffered_count": 0,
  "measurements": {
    "ecg_raw_adc": 2054,
    "ecg_rr_interval_ms": 820.0,
    "instant_bpm": 73.2,
    "r_peak_detected": true,
    "leads_off_detected": false,
    "max30102_online": true,
    "finger_detected": true,
    "ir_raw": 84500,
    "pulse_bpm": 74.2,
    "spo2_percent": 98.4,
    "perfusion_index": 2.15,
    "ecg_sample_window": [2048, 2060, "... 48 numbers total ..."]
  },
  "qos_requirements": { "max_acceptable_delay_ms": 200, "required_memory_mb": 32, "compute_units": 50.0 }
}
```

- Set `GATEWAY_ENDPOINT` in the firmware to `http://<YOUR_LAPTOP_IP>:3000/api/v1/telemetry/request`.
- `device_id` is required. Unknown devices are added automatically.
- `patient_id` can be a numeric patient ID or a text code. The server matches `patient_code` (for example `PATIENT-8812`). If no patient matches, the server creates one with that code, so data is never lost. The doctor can edit the details later.
- `measurements.ecg_sample_window` must have exactly 48 numbers (12-bit ADC counts, 0..4095, baseline 2048; decimated from 250 Hz to 62.5 Hz).
- `timestamp_ms` is the device uptime in milliseconds. It is stored as `device_timestamp_ms`, not used as the record time. The server time is used for `recorded_at`.
- `task_type` is one of `ECG_ANALYSIS`, `PULSE_SPO2_PROCESS`, `VITALS_FUSION`.
- A device is `online` when its last packet arrived in the last 10 seconds.

## Alert rules

- `leads_off`: high. Chest electrodes are detached.
- `low_signal_quality`: medium. SQI below 60%.
- `heart_rate_high` / `heart_rate_low`: high or medium, based on how far the value is from 50-120 bpm.
- `rr_interval_long` / `rr_interval_short`: high or medium, based on the R-R interval in ms.
- `arrhythmia`: medium when the clinical analysis flags an arrhythmia (low if SQI is below 60%). `LEADS_DETACHED` and `ACQUIRING_ECG_SIGNAL` do not create an arrhythmia alert.
- `spo2_low`: high below 90%, medium below 94% (only when a finger is detected).
- `perfusion_low`: low when PI is below 0.5%.
- `finger_not_detected`: low.
- `ai_anomaly`: medium when one AI model flags the patient data, high when both flag it. This alert is created only when the doctor clicks **Flag in Alerts** on a flagged AI check. It is not created on every reading.

An alert type is not repeated while the same patient already has an unacknowledged alert of
that type.

## Data storage

- The app saves all data to `FrontEnd/my-app/data/pms.json`.
- The file is created automatically on the first write.
- It holds patients, devices, vital readings (with ECG samples), alerts, and clinical records.
- Git ignores the `data/` folder. Delete `pms.json` to reset all data.
- `HF_data/pms_schema.sql` is kept as a plan for a future MySQL database. The app does not
  use it now.

## Setup

1. Install Node.js 18.18 or newer (tested on Node 22).
2. Start the web app:
   ```
   cd FrontEnd/my-app
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000`. You can add a patient now (set the **Device Patient ID** to `PATIENT-8812`), or let the first device packet create the patient and device automatically.
4. Point the ESP32-S3 firmware `GATEWAY_ENDPOINT` to `http://<YOUR_LAPTOP_IP>:3000/api/v1/telemetry/request`.
5. Or send test data with the simulator from the project root (same packet as the firmware, 2 packets per second):
   ```
   python iot/simulate_device.py --count 10
   python iot/simulate_device.py --abnormal --count 5
   ```
   Use `--device-id` and `--patient-id` to test other IDs.

## Project layout

| Folder | Contents |
|---|---|
| `FrontEnd/my-app/` | Next.js app: API routes (`src/app/api`), dashboard components (`src/components`), local JSON store (`src/lib/store.ts`), clinical analysis (`src/lib/clinical.ts`), data file (`data/pms.json`). |
| `patient-tracker/` | ESP32-S3 firmware and the LFNS admin gateway. Reference code only; the doctor frontend does not change it. |
| `HF_data/` | Old hospital dataset scripts, plus `pms_schema.sql` (future PMS/IoT schema, not used yet). |
| `Pre_Process/` | Old training-data preparation script. |
| `models/` | Old AI model training script and saved files, plus `train_kemu_models.py` and `kemu/` (KEMU Isolation Forest, autoencoder, metrics, and `model_export.json` used by the app). |
| `datasets/kemu/` | Downloaded KEMU datasets (gitignored). The telemedicine file has patient names, so do not commit it. |
| `iot/` | `simulate_device.py`, a test sender that copies the ESP32-S3 packet. |

The old hospital heart dataset code (`Pre_Process/`, old `models/` files, `ai_health_prototype_2`
database) is not used by the PMS dashboard now. Keep it for reference.

## Retrain the KEMU models (optional)

The app needs `models/kemu/model_export.json` at runtime. Retrain and regenerate it with:

```
.venv-win/Scripts/python.exe models/train_kemu_models.py
```

Use `PMS_KEMU_MODEL_PATH` if you keep `model_export.json` in another folder.

## Old data scripts (optional)

The old scripts read database credentials from environment variables. Export them or load
the root `.env.example` values before running:

```
set -a; source .env; set +a
python HF_data/load_2.0.py
python Pre_Process/data_prep_2.0.py
python models/model_create_2.py
```

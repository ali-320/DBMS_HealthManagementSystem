# For Humans: Patient Management System (PMS)

Read this file to understand what this project does and how to run it.

## What this project is

This project was a heart-disease data demo. We changed it into a **patient management system (PMS)** for doctors. Doctors can add patients and clinical records. An ESP32-S3 monitor in `patient-tracker/` sends ECG and SpO2 data over HTTP. The app stores the data, classifies it, and shows alerts when vitals are out of range.

The app does not use a database now. It saves all data in a local JSON file. You do not need MySQL to run it.

The old hospital heart dataset code is still in the repo. The PMS does not use it now. We kept it for later.

The `patient-tracker/` folder has the ESP32-S3 firmware and an admin gateway with a fog-node dashboard. We did not change that folder. The doctor frontend does not copy the admin controls (fog nodes, scenarios, fake traffic). It only uses the ESP32 packet format and the clinical rules from that folder.

## What the app can do now

- Add, view, edit, and delete patients.
- Search patients. See their device, last reading time, online status, and active alert count.
- Open a patient to see live vitals (refresh every 2 seconds), the ECG waveform chart, the reading log, alerts, and clinical records.
- Add a clinical record (note, diagnosis, prescription, or observation) as a list of field and value pairs. Doctors can pick saved fields or type new ones. New field names are saved for reuse, and saved fields can be removed from the picker.
- Register an IoT device and link it to a patient. Devices from the ESP32 are also added automatically.
- Receive ESP32 packets at `POST /api/v1/telemetry/request`. The old `POST /api/ingest` still works.
- Classify rhythm, SpO2 status, signal quality, and fused heart rate. These rules match the tracker gateway.
- Create alerts from rules on each reading. See "Alert rules" below.
- Run a local AI anomaly check in the patient modal and on the device page. The check uses the patient profile and clinical record fields (for example BP, urea, and creatinine). It flags unusual data, shows what each model scored, and lets the doctor add the flag to Alerts.
- Show a sound and a popup when a new unacknowledged alert arrives.
- No login. This was your choice for now.

## How data moves

```
ESP32-S3 (AD8232 ECG + MAX30102 SpO2)
   -> HTTP POST /api/v1/telemetry/request (JSON packet, 2 per second)
   -> Local JSON file FrontEnd/my-app/data/pms.json
   -> Clinical analysis + alert rules run on the reading
   -> Doctor dashboard polls the API and shows vitals, ECG chart, log, and alerts
```

Each ESP32 packet has these fields:

- `request_id`, `device_id`, `patient_id`, `timestamp_ms`, `task_type`, `t_device_ms`, `buffered_count`
- `measurements`:
  - `ecg_raw_adc`, `ecg_rr_interval_ms`, `instant_bpm`, `r_peak_detected`, `leads_off_detected`
  - `max30102_online`, `finger_detected`, `ir_raw`, `pulse_bpm`, `spo2_percent`, `perfusion_index`
  - `ecg_sample_window`: 48 numbers (12-bit ADC counts, 0..4095, baseline 2048)
- `qos_requirements`: `max_acceptable_delay_ms`, `required_memory_mb`, `compute_units`

The device samples ECG at 250 Hz and decimates it to 62.5 Hz. It sends a window of **exactly 48 points**. The server rejects a packet if the sample count is not 48.

How the server reads the packet:

- `device_id`: if the device is new, the server adds it.
- `patient_id`: can be a number (Patient #) or a text code. The server matches `patient_code` (for example `PATIENT-8812`). If no patient matches and the device has no patient, the server creates a patient with that code. The doctor can edit the name and details later in **Patient Info → Edit Details**.
- `timestamp_ms` is the device uptime in milliseconds. The server uses its own time for `recorded_at` and stores `timestamp_ms` as `device_timestamp_ms`.
- `task_type` is `ECG_ANALYSIS`, `PULSE_SPO2_PROCESS`, or `VITALS_FUSION`.
- If `instant_bpm` is 0, SpO2 is 0, or there is no finger, the server stores `—` for that vital so it does not make a false alert.
- A device is **online** when its last packet arrived in the last 10 seconds.

## Clinical rules (same as the tracker gateway)

- Rhythm: `LEADS_DETACHED`, `ACQUIRING_ECG_SIGNAL`, `SINUS_BRADYCARDIA` (under 60 bpm; arrhythmia under 50), `SINUS_TACHYCARDIA` (over 100 bpm; arrhythmia over 120), or `NORMAL_SINUS_RHYTHM`.
- SpO2 status: `NORMAL_OXYGENATION` (95% or more), `MILD_HYPOXEMIA` (90-94.9%), `HYPOXIA_ALERT` (under 90%), `AWAITING_FINGER_CONTACT`, or `MAX30102_I2C_DISCONNECTED`.
- Signal quality (SQI): 0-100%. It uses the ECG window peak-to-peak value and the perfusion index.
- Fused heart rate: `0.6 × ECG rate + 0.4 × pulse rate` when both are valid.

## AI anomaly check

We trained two local models on the KEMU heart-failure dataset (368 rows, 35 numeric fields): an **Isolation Forest** and a **Dense Autoencoder**. The models are in `models/kemu/`. The app reads `models/kemu/model_export.json` directly, so Python is not needed to run the app.

- **Where to see it:** in the patient modal (Live Vitals tab) and on the device page, in the **AI Anomaly Check** card. The card shows **AI flagged**, **No flag**, or **Limited data**.
- **What it uses:** patient age and gender, plus the newest value of each clinical record field. Field names are matched to model fields, for example `BP` -> blood pressure, `urea` -> blood urea, `creatinine` -> serum creatinine, `hemoglobin` -> hemoglobin. The card lists the fields used and where they came from.
- **Missing fields:** the model has 35 fields. Missing fields are filled with the middle value (median) from the training data. The card shows how many fields were provided and how many were filled.
- **Flag in Alerts:** when the check is flagged, the doctor can click **Flag in Alerts**. This adds an `ai_anomaly` alert once. It is not repeated while the alert is still unacknowledged.
- **Limits:** the models do not include live SpO2, heart rate, or ECG waveform yet. They use the patient profile and clinical records. With few fields, the result is weak. Treat the flag as a hint, not a diagnosis. We will improve the models later.
- **Retrain:** from the project root, run `.venv-win/Scripts/python.exe models/train_kemu_models.py`. This updates `models/kemu/model_export.json` too.
- **Datasets:** `datasets/kemu/` has the KEMU telemedicine file (mostly text, with patient names, not used for these models) and the heart-failure file (used for training). Git ignores this folder. Do not commit the telemedicine file because it contains patient names.

## Where data is stored

- File: `FrontEnd/my-app/data/pms.json`.
- The app makes this file and folder on the first save.
- It holds patients, devices, readings (with ECG points and firmware fields), alerts, and clinical records.
- Git ignores the `data/` folder.
- To reset all data, stop the app and delete `FrontEnd/my-app/data/pms.json`.

## Project folders

| Folder | What is inside |
|---|---|
| `FrontEnd/my-app/` | Next.js 15 app. API routes are in `src/app/api`. UI is in `src/app/page.tsx` and `src/components`. The JSON store is `src/lib/store.ts`. Clinical rules are in `src/lib/clinical.ts`. |
| `patient-tracker/` | ESP32-S3 firmware, gateway server, admin dashboard, and docs. Do not change it for frontend work. |
| `HF_data/pms_schema.sql` | Plan for a future MySQL schema. The app does not use it now. |
| `HF_data/` (other files) | Old hospital dataset SQL and Python loader scripts. Not used by the PMS. |
| `Pre_Process/` | Old Python data preparation script and CSV files. |
| `models/` | Old AI training files, plus `train_kemu_models.py` and `kemu/` (KEMU models and `model_export.json` used by the app). |
| `datasets/kemu/` | Downloaded KEMU datasets. Git ignores this folder. |
| `iot/simulate_device.py` | Test script. It sends the same packet as the ESP32-S3 firmware. |

## First-time setup

You need Node.js and npm. Python 3 is only needed for the simulator, old scripts, and retraining the KEMU models. The app only needs `models/kemu/model_export.json`, which is already in the repo. You do not need MySQL.

1. **Start the web app.**
   ```bash
   cd FrontEnd/my-app
   npm install
   npm run dev
   ```
   Open `http://localhost:3000`.

2. **Add a patient (optional).**
   - In the **Patients** tab, click Add Patient and fill the form.
   - Set **Device Patient ID** to the `PATIENT_ID` in the firmware, for example `PATIENT-8812`.
   - If you skip this, the first packet creates a patient with that code. You can edit it later.

3. **Connect the ESP32-S3.**
   - Run `python gateway_server.py` only if you want the tracker admin dashboard. It is not needed for the doctor app.
   - In the firmware, set `WIFI_SSID`, `WIFI_PASSWORD`, and:
     ```cpp
     const char* GATEWAY_ENDPOINT = "http://<YOUR_LAPTOP_IP>:3000/api/v1/telemetry/request";
     ```
   - Flash the firmware. The device sends a packet every 500 ms.

4. **Or send test data.**
   From the project root:
   ```bash
   python iot/simulate_device.py --count 10
   python iot/simulate_device.py --abnormal --count 5
   ```
   The simulator uses only the Python standard library. Options: `--url`, `--interval`, `--count 0` (run until stopped), `--device-id`, `--patient-id`.

## Alert rules

The server checks each reading. It makes an alert when a rule matches.

| Alert type | When | Severity |
|---|---|---|
| `leads_off` | Chest electrodes are detached | high |
| `low_signal_quality` | SQI is below 60% | medium |
| `heart_rate_high` | HR above 120 (medium) or 150 (high) | medium / high |
| `heart_rate_low` | HR below 50 (medium) or 40 (high) | medium / high |
| `rr_interval_long` | RR above 1200 ms (medium) or 1500 ms (high) | medium / high |
| `rr_interval_short` | RR below 300 ms | medium |
| `arrhythmia` | Clinical analysis flags an arrhythmia | medium (low if SQI < 60) |
| `spo2_low` | SpO2 below 94 (medium) or 90 (high), only when finger is detected | medium / high |
| `perfusion_low` | PI below 0.5% | low |
| `finger_not_detected` | Finger is not on the sensor | low |
| `ai_anomaly` | Doctor clicks **Flag in Alerts** on a flagged AI check | medium (high if both models flag) |

The server does not create a new alert if the same patient already has an unacknowledged alert of that type. The doctor can acknowledge an alert in the Alerts tab. The `ai_anomaly` alert is created only by the AI card button, not on every reading.

## Important choices made so far

- Data is stored in a local JSON file for now. A database can replace it later.
- The SQL schema `HF_data/pms_schema.sql` is kept as a future plan. The frontend has no SQL code.
- No login for now.
- Device data comes by HTTP POST to the app API. No MQTT or WebSocket.
- The doctor frontend uses the ESP32 packet format and clinical rules from `patient-tracker/`, but not its admin dashboard or fog-node logic.
- `patient-tracker/` is not changed by frontend work.
- Old hard-coded database password and old hard-coded folder path were removed from scripts. Scripts now read environment variables.
- Old unused API routes and old dashboard components were deleted.
- Google Fonts import was removed from the Next.js layout. The app uses system fonts, so the build works offline.

## What is not done yet

- We checked the API flow with curl and the simulator. We did not view the pages in a browser yet. Look at the dashboard in your browser to check the layout, charts, and the new AI card.
- The old heart dataset code and old models are still not connected to the PMS. Only the new KEMU Isolation Forest and autoencoder are connected.
- The new models do not use live SpO2, heart rate, or ECG waveform yet. They use the patient profile and clinical record fields.
- The models are weak (small training set, no healthy baseline). We will improve them later.
- No user accounts or roles.
- No authentication on the API.

## Next steps if you continue

1. Start the app and check adding a patient, a device, simulator data, and the AI card in the browser.
2. Check that alerts appear and can be acknowledged.
3. Improve the KEMU models with normal data or bigger datasets, and add live-reading fields to training.
4. Later, replace the JSON file with a MySQL database if needed.
5. Add login if needed later.

## Notes for contributors

- Read `docs/FOR_AI.md` if you want a technical handoff.
- Do not commit access tokens. Git ignores `data/` and `.env*`.
- Do not change `patient-tracker/` when you change the doctor frontend.
- If Git asks for a password on push, use a fine-grained token with repository permission **Contents: Read and write** for this repository.

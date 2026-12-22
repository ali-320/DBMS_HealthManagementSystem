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
| `models/` | Old AI model training script and trained model files. |
| `iot/simulate_device.py` | Test script. It sends the same packet as the ESP32-S3 firmware. |

## First-time setup

You need Node.js and npm. Python 3 is only needed for the simulator and old scripts. You do not need MySQL.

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

The server does not create a new alert if the same patient already has an unacknowledged alert of that type. The doctor can acknowledge an alert in the Alerts tab.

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

- We checked the API flow with curl and the simulator. We did not view the pages in a browser yet. Look at the dashboard in your browser to check the layout and charts.
- The old heart dataset and the old AI models are not connected to the PMS. You said to discuss this later.
- No user accounts or roles.
- No authentication on the API.

## Next steps if you continue

1. Start the app and check adding a patient, a device, and simulator data in the browser.
2. Check that alerts appear and can be acknowledged.
3. Later, replace the JSON file with a MySQL database if needed.
4. Decide if the old dataset or AI models should feed the PMS.
5. Add login if needed later.

## Notes for contributors

- Read `docs/FOR_AI.md` if you want a technical handoff.
- Do not commit access tokens. Git ignores `data/` and `.env*`.
- Do not change `patient-tracker/` when you change the doctor frontend.
- If Git asks for a password on push, use a fine-grained token with repository permission **Contents: Read and write** for this repository.

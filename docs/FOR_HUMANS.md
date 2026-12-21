# For Humans: Patient Management System (PMS)

Read this file to understand what this project does and how to run it.

## What this project is

This project was a heart-disease data demo. We changed it into a **patient management system (PMS)**. Doctors can add patients and clinical records. A wearable IoT monitor (ESP32) sends ECG and SpO2 data over HTTP. The app stores the data and shows alerts when vitals are out of range.

The app does not use a database now. It saves all data in a local JSON file. You do not need MySQL to run it.

The old hospital heart dataset code is still in the repo. The PMS does not use it now. We kept it for later.

## What the app can do now

- Add, view, edit, and delete patients.
- Search patients. See their device, last reading time, and active alert count.
- Open a patient to see live vitals, the ECG waveform chart, recent readings, alerts, and clinical records.
- Add a clinical record (note, diagnosis, prescription, or observation).
- Register an IoT device and link it to a patient.
- Receive device packets at `POST /api/ingest`.
- Create alerts from simple rules on each reading. See "Alert rules" below.
- Show a sound and a popup when a new unacknowledged alert arrives.
- No login. This was your choice for now.

## How data moves

```
ESP32 monitor (ECG + SpO2)
   -> HTTP POST /api/ingest (JSON packet)
   -> Local JSON file FrontEnd/my-app/data/pms.json
   -> Alert rules run on the reading
   -> Dashboard polls the API and shows vitals, ECG chart, and alerts
```

Each packet has these fields:

- `device_id` (required)
- `patient_id` (optional if the device is assigned to a patient)
- `recorded_at` (optional ISO date; server time is used if missing)
- `heart_rate_bpm`, `rr_interval_ms`, `rhythm_class`, `signal_quality_index`
- `leads_off` (true/false)
- `spo2`, `pulse_rate_bpm`, `perfusion_index`, `finger_detected`
- `ecg`: `{ sample_rate_hz: 250, unit: "mV", samples: [48 numbers] }`

The device samples ECG at 250 Hz. It sends a decimated window of **exactly 48 points**. The server rejects a packet if the sample count is not 48.

## Where data is stored

- File: `FrontEnd/my-app/data/pms.json`.
- The app makes this file and folder on the first save.
- It holds patients, devices, readings (with ECG points), alerts, and clinical records.
- Git ignores the `data/` folder.
- To reset all data, stop the app and delete `FrontEnd/my-app/data/pms.json`.

## Project folders

| Folder | What is inside |
|---|---|
| `FrontEnd/my-app/` | Next.js 15 app. API routes are in `src/app/api`. UI is in `src/app/page.tsx` and `src/components`. The JSON store is `src/lib/store.ts`. |
| `HF_data/pms_schema.sql` | Plan for a future MySQL schema. The app does not use it now. |
| `HF_data/` (other files) | Old hospital dataset SQL and Python loader scripts. Not used by the PMS. |
| `Pre_Process/` | Old Python data preparation script and CSV files. |
| `models/` | Old AI model training script and trained model files. |
| `iot/simulate_device.py` | Test script. It pretends to be the ESP32 and sends packets to the app. |

## First-time setup

You need Node.js and npm. Python 3 is only needed for the simulator and old scripts. You do not need MySQL.

1. **Start the web app.**
   ```bash
   cd FrontEnd/my-app
   npm install
   npm run dev
   ```
   Open `http://localhost:3000`.

2. **Add a patient and a device.**
   - In the **Patients** tab, click Add Patient and fill the form.
   - In the **Devices** tab, register a device such as `ECG-001` and assign it to the patient.
   - Or let the simulator register the device for you with `--register`.

3. **Send test data.**
   From the project root:
   ```bash
   python iot/simulate_device.py --patient-id 1 --device-id ECG-001 --register --count 10
   python iot/simulate_device.py --patient-id 1 --device-id ECG-001 --abnormal --count 5
   ```
   The simulator uses only the Python standard library. Options: `--url`, `--interval`, `--count 0` (run until stopped).

## Alert rules

The server checks each reading. It makes an alert when a rule matches.

| Alert type | When | Severity |
|---|---|---|
| `leads_off` | Chest electrodes are detached | high |
| `low_signal_quality` | SQI is below 60 | medium |
| `heart_rate_high` | HR above 120 (medium) or 150 (high) | medium / high |
| `heart_rate_low` | HR below 50 (medium) or 40 (high) | medium / high |
| `rr_interval_long` | RR above 1200 ms (medium) or 1500 ms (high) | medium / high |
| `rr_interval_short` | RR below 300 ms | medium |
| `arrhythmia` | Rhythm is not "Normal Sinus Rhythm" | medium (low if SQI < 60) |
| `spo2_low` | SpO2 below 94 (medium) or 90 (high), only when finger is detected | medium / high |
| `perfusion_low` | PI below 0.5% | low |
| `finger_not_detected` | Finger is not on the sensor | low |

The server does not create a new alert if the same patient already has an unacknowledged alert of that type. The doctor can acknowledge an alert in the Alerts tab.

## Important choices made so far

- Data is stored in a local JSON file for now. A database can replace it later.
- The SQL schema `HF_data/pms_schema.sql` is kept as a future plan. The frontend has no SQL code.
- No login for now.
- Device data comes by HTTP POST to the app API. No MQTT or WebSocket.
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
- If Git asks for a password on push, use a fine-grained token with repository permission **Contents: Read and write** for this repository.

# Patient Management System with IoT Monitoring

A patient management system (PMS) for doctors and clinic staff. It stores patients and
clinical records, receives live data from an IoT ECG/SpO2 monitor (ESP32), and creates
alerts when vitals are out of range. Data is saved in a local JSON file. No database is
needed.

## Features

- Add and search patients, view their profile and medical notes.
- Add clinical records (notes, diagnoses, prescriptions, observations) by doctors.
- Register IoT devices and link each device to a patient.
- Receive device packets over HTTP: `POST /api/ingest`.
- Store vital readings and the 48-point ECG waveform window for each reading.
- Automatic alerts from rules on each reading (see below).
- Live dashboard: latest vitals, ECG waveform chart, recent readings, alert list.

## IoT device packet format

The ESP32 (or a gateway script) sends a JSON packet to `POST /api/ingest`:

```json
{
  "device_id": "ECG-001",
  "patient_id": 1,
  "recorded_at": "2026-12-20T12:00:00Z",
  "heart_rate_bpm": 78,
  "rr_interval_ms": 769,
  "rhythm_class": "Normal Sinus Rhythm",
  "signal_quality_index": 95,
  "leads_off": false,
  "spo2": 98,
  "pulse_rate_bpm": 79,
  "perfusion_index": 2.4,
  "finger_detected": true,
  "ecg": {
    "sample_rate_hz": 250,
    "unit": "mV",
    "samples": [0.01, -0.02, "... 48 numbers total ..."]
  }
}
```

- `device_id` is required. Register the device first in the Devices tab.
- `patient_id` is optional if the device is already assigned to a patient.
- `ecg.samples` must have exactly 48 numbers (the decimated waveform window).
- `recorded_at` is optional. The server time is used if it is missing.

## Alert rules

- `leads_off`: high. Chest electrodes are detached.
- `low_signal_quality`: medium. SQI below 60.
- `heart_rate_high` / `heart_rate_low`: high or medium, based on how far the value is from 50-120 bpm.
- `rr_interval_long` / `rr_interval_short`: high or medium, based on the R-R interval in ms.
- `arrhythmia`: medium when rhythm is not "Normal Sinus Rhythm" (low if SQI is below 60).
- `spo2_low`: high below 90%, medium below 94% (only when a finger is detected).
- `perfusion_low`: low when PI is below 0.5%.
- `finger_not_detected`: low.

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
3. Open `http://localhost:3000`:
   - Add a patient in the Patients tab.
   - Register a device (for example `ECG-001`) and assign it to the patient in the Devices tab.
4. Send test data with the simulator from the project root:
   ```
   python iot/simulate_device.py --patient-id 1 --device-id ECG-001 --register --count 10
   python iot/simulate_device.py --patient-id 1 --device-id ECG-001 --abnormal --count 5
   ```
   Add `--register` if the device does not exist yet.

## Project layout

| Folder | Contents |
|---|---|
| `FrontEnd/my-app/` | Next.js app: API routes (`src/app/api`), dashboard components (`src/components`), local JSON store (`src/lib/store.ts`), data file (`data/pms.json`). |
| `HF_data/` | Old hospital dataset scripts, plus `pms_schema.sql` (future PMS/IoT schema, not used yet). |
| `Pre_Process/` | Old training-data preparation script. |
| `models/` | Old AI model training script and saved model files. |
| `iot/` | `simulate_device.py`, a test sender for the IoT ingest endpoint. |

The old hospital heart dataset code (`Pre_Process/`, `models/`, `ai_health_prototype_2`
database) is not used by the PMS dashboard now. Keep it for reference.

## Old data scripts (optional)

The old scripts read database credentials from environment variables. Export them or load
the root `.env.example` values before running:

```
set -a; source .env; set +a
python HF_data/load_2.0.py
python Pre_Process/data_prep_2.0.py
python models/model_create_2.py
```

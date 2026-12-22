# For AI Models: Technical Handoff

This file is a concise technical map of the repo. Read it before you change code.

## Goal and current state

- The repo was converted from an old heart-disease dataset demo into a **PMS with IoT monitoring**.
- Stack: Next.js 15.4.6 (App Router), React 19, TypeScript 5, Tailwind 4, shadcn-style UI components, `recharts`, `sonner`.
- **Storage is a local JSON file, not a database.** `mysql2` was removed. Frontend code has no SQL. There are no DB env vars for the app.
- New code: `src/lib/store.ts` reads/writes `FrontEnd/my-app/data/pms.json` (folder is gitignored and created on demand).
- Device transport: HTTP `POST /api/v1/telemetry/request` with the ESP32-S3 packet shape from `patient-tracker/` (nested `measurements`, 48-point 12-bit `ecg_sample_window`, 2 Hz). `POST /api/ingest` also accepts the older flat packet (`ecg.samples`). No MQTT, no WebSocket, no auth.
- `patient-tracker/` (firmware, LFNS gateway/admin dashboard) is the source of the packet format and clinical rules. Do not modify it. The doctor frontend does not use its fog-node logic or admin controls.
- Old dataset pipeline (`HF_data/*.py`, `Pre_Process/`, `models/`, old DB `ai_health_prototype_2`) is **intentionally left in place and untouched** except env-var/path fixes. Do not drop or modify old tables.
- `HF_data/pms_schema.sql` stays as a plan for a future MySQL database. The app does not use it.
- Working tree changes are **uncommitted** on branch `main`.
- KEMU integration: local Isolation Forest + Dense Autoencoder are exported to `models/kemu/model_export.json` and run inside the Next.js server (`src/lib/ai-models.ts`). No Python is needed at runtime. `GET/POST /api/patients/[id]/analysis` scores the patient profile and clinical record fields, and the AI card shows flags in the patient modal and device page. Live ESP32 vitals (HR, SpO2, ECG) are **not** in the 35 model fields yet.
- KEMU datasets (`datasets/kemu/`, gitignored): telemedicine ZIP/CSV (27,882 rows, mostly text, contains patient names) and heart-failure CSV (368 rows, 60 columns, used for training).
- Verification status:
  - `npm run build` in `FrontEnd/my-app` passes (compile, lint, typecheck, all routes including `POST /api/v1/telemetry/request` and `/api/patients/[id]/analysis`).
  - KEMU API checked with `next start -p 3100` and curl: `GET /api/patients/1/analysis` returned flagged by Dense Autoencoder (4 of 35 fields used: age, male, bp=180, b_urea=900); `POST { create_alert: true }` created alert #14 (`ai_anomaly`, medium); a second POST returned `alert_created: false` for dedupe; unknown patient -> 404. `pms.json` was restored to the backup after the test.
  - Runtime API flow was tested with `next start -p 3100`, curl, and the updated `iot/simulate_device.py` (ESP32-S3 packet, 2 Hz): first packet auto-created patient `PATIENT-8812` + device `ESP32S3-BED-04`; readings stored 48 ADC samples, task type, request ID, SQI%, rhythm/SpO2 labels, fused HR; `--abnormal` packets created alerts and dedupe worked; device status went offline after the 10 s window; patient PATCH/duplicate `patient_code` -> 409; bad window (47 points) -> 400; legacy flat `POST /api/ingest` -> 201; second device/patient auto-provisioned; test rows were removed and the existing user data was kept.
  - Earlier flow also tested: patient create, device register/patch/delete, alert acknowledge, records add/list, patient delete, 404 on unknown device.
  - UI pages were **not** viewed in a browser (no Chrome in this environment). Layout and charts need a visual check.

## Repo map

```
HF_data/
  pms_schema.sql            Future MySQL schema (patients, devices, vital_readings, ecg_waveforms, alerts, clinical_records)
  load_2.0.py, load_csv_to_mysql.py   Old dataset loaders (env vars; DB ai_health_prototype_2)
  SQL_structure.sql, SQL_struc_2.sql, insert_patients.sql, Choosing.txt   Old dataset files
Pre_Process/
  data_prep_2.0.py, Combine.py, CSVs   Old training-data prep
models/
  model_create_2.py, _2 model artifacts (.h5, .pkl)   Old model training (env vars, Path(__file__) root)
  train_kemu_models.py      Trains Isolation Forest + autoencoder on KEMU heart-failure data and writes kemu/model_export.json
  kemu/                     iso_forest.joblib, autoencoder.joblib, metrics.json, model_export.json
datasets/kemu/              Downloaded KEMU data (gitignored; telemedicine CSV has PII)
iot/
  simulate_device.py        Stdlib-only simulator sending the ESP32-S3 packet to /api/v1/telemetry/request
docs/
  FOR_HUMANS.md, FOR_AI.md  This doc and the human guide
patient-tracker/            Separate Git repo: ESP32-S3 firmware + LFNS gateway/admin dashboard (edit only for tracker tasks)
FrontEnd/my-app/
  src/lib/store.ts          JSON store: types, readStore, updateStore, nowIso, safeLimit, isDeviceOnline
  src/lib/clinical.ts       analyzeVitals() mirroring fog_runtime._execute_clinical_analysis (rhythm, SpO2 status, SQI, fused HR)
  src/lib/ingest.ts         Shared packet parser/storage for both packet formats; auto-provisions tracker devices/patients
  src/lib/iot-alerts.ts     assessReading(reading) -> AlertRule[] (pure rule engine)
  src/lib/ai-models.ts      Loads models/kemu/model_export.json and runs tree + neural-net inference in JS
  src/lib/ai-features.ts    Maps patient profile and clinical record field names to the 35 model features
  src/lib/ai-analysis.ts    analyzePatientData(patient, records) -> AiAnalysisResult
  src/lib/type.ts           Shared TS types: Patient, Device, VitalReading, MonitoringDevice, AlertItem, ClinicalRecord, AiAnalysisResult
  src/lib/format.ts         Display formatters (ISO dates, rhythm/SpO2 labels, ms time)
  src/lib/monitoring.ts     buildMonitoringDevices(): device cards with status, patient, latest reading
  src/app/page.tsx          Dashboard: Patients / Monitoring / Alerts / Devices tabs, 5s polling (2s for Monitoring)
  src/app/monitoring/[deviceId]/page.tsx  Device page: live vitals, ECG chart, patient details, reading history, clinical records
  src/app/layout.tsx        System fonts (no next/font Google Fonts; build works offline)
  src/app/api/...           Route handlers (see API contract)
  src/components/
    add-patient-dialog.tsx, patient-details-modal.tsx, alerts-panel.tsx,
    devices-panel.tsx, monitoring-panel.tsx, alert-system.tsx, ai-analysis-card.tsx
    ui/*                    shadcn-style primitives
  data/pms.json             Runtime data file (created on first write, gitignored)
```

Deleted in the conversion (do not re-add): `src/lib/db.ts`, `.env.example`, `.env.local`, `api/anomalies/`, `api/patients/[id]/heart_data/`, `components/anomaly-monitor.tsx`, `components/vitals-dashboard.tsx`. References to them were removed.

## JSON store (`src/lib/store.ts`)

- File path: `path.join(process.cwd(), "data", "pms.json")` (Next runs with cwd = `FrontEnd/my-app`).
- Shape: `{ patients: PatientRow[], devices: DeviceRow[], readings: ReadingRow[], alerts: AlertRow[], records: ClinicalRecordRow[], record_fields: string[], counters: { patient, reading, alert, record } }`.
- IDs are incrementing numbers from `counters`; `normalize()` raises counters above existing max IDs to avoid collisions if the file is hand-edited.
- Timestamps are ISO strings (`new Date().toISOString()`); sorting uses string compare on ISO dates.
- `readStore()` loads the file (returns empty data if missing).
- `updateStore(mutator)` runs mutator inside a serialized write queue (stored on `globalThis.__pmsWriteQueue` to survive hot reload), then writes atomically via `pms.json.tmp` + `rename`. Use it for every mutation. Do not write the file directly.
- If `pms.json` is corrupt JSON, reads throw and routes return 500 with a server log; the file is not overwritten.
- ECG waveform is embedded in each `ReadingRow`: `ecg_samples: number[]`, `ecg_unit`, `ecg_sample_rate_hz`, `ecg_points`. There is no separate waveform table/array.
- No size cap on `readings` yet. Add pruning if long runs of the simulator or ESP32 fill the file.

### Row shapes

- `PatientRow`: `patient_id`, `full_name`, `patient_code` (text ID used by the firmware, e.g. `PATIENT-8812`, or null; unique case-insensitive), `age`, `gender` ("Male"|"Female"|"Other"|null), `phone`, `blood_group`, `address`, `medical_notes`, `created_at`, `updated_at`.
- `DeviceRow`: `device_id`, `device_name`, `patient_id` (null or patient), `status` ("online"|"offline"), `last_seen` (ISO or null), `created_at`. One device maps to at most one patient. API reads derive online status from `last_seen` with a 10 s window (`isDeviceOnline`); stored `status` is still set to `online` on ingest.
- `ReadingRow`: `reading_id`, `patient_id`, `device_id`, `recorded_at`, `heart_rate_bpm` (ECG edge rate), `heart_rate_fused_bpm`, `rr_interval_ms`, `spo2`, `spo2_status`, `pulse_rate_bpm`, `perfusion_index`, `rhythm_class`, `arrhythmia_detected`, `hr_pulse_delta_bpm`, `signal_quality_index` (0-100), `leads_off`, `finger_detected`, firmware fields `request_id`, `task_type`, `device_timestamp_ms`, `t_device_ms`, `buffered_count`, `ecg_raw_adc`, ECG fields above (`ecg_unit` "ADC" and rate 62.5 for tracker packets), `created_at`.
- `AlertRow`: `alert_id`, `patient_id`, `reading_id` (number|null), `alert_type`, `severity` ("low"|"medium"|"high"), `message`, `details` (object|null), `acknowledged`, `created_at`.
- `ClinicalRecordRow`: `record_id`, `patient_id`, `doctor_name`, `record_type` (default "note"), `title` (legacy, nullable), `notes` (nullable), `fields` (`{ name, value }[]`), `created_at`. `record_fields` is a shared list of saved field names used by the record form picker.
- `normalize()` fills missing `patient_code` (null) and new reading fields so old data files still load.

## API contract

All handlers return JSON. Errors use `{ error: string }` with 400/404/500. GET routes set `export const dynamic = "force-dynamic"`. Dynamic route `params` is a `Promise` in Next 15 and must be awaited. No env vars or setup are needed.

- `GET /api/patients` — patients sorted newest first, with `reading_count`, `last_reading_at`, `active_alerts`, `device_id` (device with newest `last_seen` for that patient, or null), `device_online` (10 s window).
- `POST /api/patients` — body: `full_name` (required), `patient_code` (optional text ID, unique case-insensitive, duplicate -> 409), `age` (0-130), `gender`, `phone`, `blood_group`, `address`, `medical_notes`. Returns 201 `{ patient_id, full_name, message }`.
- `GET /api/patients/[id]` — patient fields plus `reading_count`, `active_alerts`, `devices` (`device_id`, `device_name`, `status` derived from `last_seen`, `last_seen`, sorted by `last_seen` desc); 404 if not found.
- `PATCH /api/patients/[id]` — updates only sent fields among `full_name`, `patient_code` (empty/null clears it; duplicate -> 409), `age`, `gender`, `phone`, `blood_group`, `address`, `medical_notes`; 400 if no valid fields. `DELETE /api/patients/[id]` removes readings, alerts, records for the patient and sets assigned devices' `patient_id` to null.
- `GET /api/patients/[id]/readings?limit=20` — newest-first full `ReadingRow` objects (includes tracker fields and ECG window). `limit` clamped by `safeLimit`.
- `GET /api/patients/[id]/records`, `POST /api/patients/[id]/records` — record data: `doctor_name`, `record_type`, `title`, `notes`, `fields` (`[{ name, value }]`). POST requires at least one field, title, or notes; field names are unique per record and new field names are added to `record_fields`. Legacy `title`/`notes` still work. Returns 201 `{ record_id, patient_id, message, record_fields }`; 400 for bad input; 404 for unknown patient.
- `GET /api/record-fields` — saved field names for the record form picker. `DELETE /api/record-fields?name=<field>` — removes a saved field name (existing records keep their values); 404 if not found.
- `GET /api/alerts?acknowledged=false&patient_id=1&limit=50` — alerts newest first with `patient_name`. `acknowledged=true/false` exact filter; omit for all.
- `PATCH /api/alerts/[id]` — body optional `{ acknowledged?: boolean }` (default true). Returns 404 if not found.
- `GET /api/devices` — devices newest first with `patient_name`; `status` derived from `last_seen` (10 s window).
- `POST /api/devices` — body `{ device_id (required), device_name?, patient_id? }`. Upsert: existing device keeps old `device_name` if new name is empty/null, and `patient_id` is always overwritten (null unassigns). New devices start `status: "offline"`, `last_seen: null`. Unknown patient -> 404. Returns 201 `{ device_id, message: "Device saved" }`.
- `PATCH /api/devices/[device_id]` — body `{ device_name?, patient_id? }`; `patient_id: null` or `""` removes the assignment; unknown patient -> 404; 400 if no valid fields.
- `DELETE /api/devices/[device_id]` — removes the device and its readings; alerts that pointed at those readings get `reading_id: null`. 404 if not found.
- `GET /api/monitoring` — every device with `status`, resolved `patient_id`/`patient_name`/`patient_code` (assigned patient, else the patient of the device's latest reading), and `latest_reading`; online devices first.
- `GET /api/monitoring/[deviceId]` — one entry from the same builder; 404 if unknown.
- `POST /api/v1/telemetry/request` — ESP32-S3 firmware packet intake (below). Returns the stored reading ACK with `status: "OK"`, `request_id`/`reading_id`, `patient_id`, `device_id`, `rhythm`, `rhythm_class`, `spo2_status`, `alerts_created`.
- `POST /api/ingest` — same handler; accepts the nested tracker packet and the older flat packet.
- `GET /api/patients/[id]/analysis` — runs the KEMU models on the latest patient profile and clinical records; returns `{ patient_id, generated_at, flagged, status: "flagged"|"normal"|"limited", flagged_by, models: { isolation_forest, autoencoder }, features_used, provided_count, total_features, missing_count, note }`. `status` is `limited` when only age/gender are available. 404 if patient missing; 500 if `model_export.json` cannot be loaded.
- `POST /api/patients/[id]/analysis` — body optional `{ create_alert?: boolean }`. Runs the same analysis; when `create_alert` is true and flagged, adds an unacknowledged `ai_anomaly` alert (severity `medium`, or `high` when both models flag), skipping if one is already active. Returns `{ analysis, alert_created, alert_id, message }`. `reading_id` on the alert is the patient's latest reading, or null.
- `GET /api/alert_sound` — generated WAV beep for the alert sound.

## Ingest flow (`src/lib/ingest.ts`, used by both ingest routes)

Packet shape detection: a body with a `measurements` key is a tracker packet; otherwise it is the legacy flat packet.

1. Parse JSON object body; invalid JSON or non-object -> 400.
2. `device_id` required non-empty string -> else 400 (trimmed to 64 chars).
3. Tracker path (`measurements` object):
   - `measurements.ecg_sample_window` must be an array of exactly 48 finite numbers -> else 400. `ecg_unit="ADC"`, `ecg_sample_rate_hz=62.5`, `ecg_points=48`.
   - Map vitals: `instant_bpm` -> `heart_rate_bpm` (null if `<=1` or leads off), `ecg_rr_interval_ms` -> `rr_interval_ms`, `spo2_percent` -> `spo2`, `pulse_bpm` -> `pulse_rate_bpm`, `perfusion_index`, `leads_off_detected` -> `leads_off`, `finger_detected`, `ecg_raw_adc`. If `finger_detected` is false, SpO2/pulse/PI are stored null. `rr_interval_ms` is null when leads off.
   - Run `analyzeVitals()` (`src/lib/clinical.ts`): sets `rhythm_class`, `arrhythmia_detected`, `spo2_status`, `signal_quality_index` (0-100), `heart_rate_fused_bpm`, `hr_pulse_delta_bpm`.
   - Store `request_id`, `task_type` (default/unknown -> `ECG_ANALYSIS`), `device_timestamp_ms` from `timestamp_ms` (uptime, not wall time), `t_device_ms`, `buffered_count`, `ecg_raw_adc`.
   - `recorded_at` is server time unless a valid ISO `recorded_at` is sent.
   - Inside `updateStore`: auto-create unknown device (`device_name=null`, assigned to resolved patient). Resolve patient in this order: numeric `patient_id` (number or digit string), `patient_code` (case-insensitive), existing device assignment, else auto-create patient (`full_name` = raw ref, `patient_code` = ref, note "Created automatically from device telemetry."). No ref and no device assignment -> 400. Device is assigned to the resolved patient, `status="online"`, `last_seen` = timestamp.
4. Legacy path (`/api/ingest` without `measurements`):
   - `ecg.samples` must be an array of exactly 48 finite numbers -> else 400. `ecg.unit` default "mV"; `ecg.sample_rate_hz` default 250.
   - `recorded_at` optional ISO; invalid -> 400; missing -> server time. `patient_id` if sent must be an integer.
   - Unknown device -> 404. `patient_id` = body id or device's assigned patient; none -> 400; unknown patient -> 404. No auto-create.
   - Fields map directly from the flat body; `arrhythmia_detected` = rhythm set and not a normal rhythm; tracker-only fields stay null.
5. Both paths: append `ReadingRow`, run `assessReading(reading)`, skip any `alert_type` already unacknowledged for the patient, append new `AlertRow`s, collect `alerts_created`.
6. Response 201: `{ status: "OK", message: "Reading stored", reading_id, waveform_id, patient_id, device_id, rhythm, rhythm_class, spo2_status, alerts_created }` where `waveform_id` equals `reading_id`.

## Clinical analysis (`src/lib/clinical.ts`)

Mirrors `patient-tracker/remote-patient-management-system/core/fog_runtime.py::_execute_clinical_analysis` (SQI is returned as 0-100 instead of 0-1):

- Rhythm: `LEADS_DETACHED`; `ACQUIRING_ECG_SIGNAL` if ECG bpm <= 1; `SINUS_BRADYCARDIA` if < 60 (arrhythmia if < 50); `SINUS_TACHYCARDIA` if > 100 (arrhythmia if > 120); else `NORMAL_SINUS_RHYTHM`.
- SpO2 status: `MAX30102_I2C_DISCONNECTED`, `AWAITING_FINGER_CONTACT` (no finger or SpO2 <= 1), `NORMAL_OXYGENATION` (>= 95), `MILD_HYPOXEMIA` (>= 90), `HYPOXIA_ALERT` (< 90).
- SQI: 0.25 base + 0.40 if ECG not off and window peak-to-peak > 80 + 0.35 if finger and PI > 0.2; cap 0.99; × 100, rounded.
- Fused HR: `0.6*ECG + 0.4*pulse` when both valid; else the valid one; else null. `hr_pulse_delta_bpm = |ECG - pulse|`.

## Alert rules (`src/lib/iot-alerts.ts`)

Pure function `assessReading(reading: IngestReading)` returns drafts `{ alert_type, severity, message, details }`. Checks run only when the related field is non-null (except leads_off/finger checks):

- `leads_off`: high.
- `low_signal_quality`: medium if SQI < 60 (percent).
- `heart_rate_high`: medium if HR > 120, high if HR > 150.
- `heart_rate_low`: medium if HR < 50, high if HR < 40.
- `rr_interval_long`: medium if > 1200 ms, high if > 1500 ms.
- `rr_interval_short`: medium if < 300 ms.
- `arrhythmia`: rhythm is set, not normal (normal names plus underscore form `normal_sinus_rhythm`), not `LEADS_DETACHED`/`ACQUIRING_ECG_SIGNAL`, and `arrhythmia_detected` is true (undefined counts as true for legacy callers); medium, or low when SQI < 60.
- `spo2_low` (only if finger detected): medium if < 94, high if < 90.
- `perfusion_low`: low if < 0.5.
- `finger_not_detected`: low if false.
- `ai_anomaly`: created only by `POST /api/patients/[id]/analysis` with `create_alert: true` when the AI check is flagged (medium if one model flags, high if both). Deduped in the analysis route while an unacknowledged `ai_anomaly` alert exists for the patient.

Dedupe lives in `ingest.ts`: an alert type is skipped while the patient has an unacknowledged alert of that type. After acknowledgment, the next matching reading creates a new alert.

## Frontend behavior

- `page.tsx`: polls `/api/patients`, `/api/alerts?limit=100`, `/api/devices`, `/api/monitoring` every 5s (Monitoring tab polls `/api/monitoring` every 2s). Controlled tabs: Patients / Monitoring / Alerts / Devices; `?tab=<name>` selects a tab and tab changes update the URL. Add patient dialog (has optional `patient_code`), patient details modal, alerts panel, devices panel, monitoring panel. Patient badge shows device online state; search also matches `patient_code`.
- `monitoring-panel.tsx`: one card per ESP32 device with device name, patient name, online badge, ECG HR, fused HR, SpO2, pulse, ECG sparkline, rhythm, SQI, last reading time, contact warnings. Each card links to `/monitoring/[deviceId]`.
- `app/monitoring/[deviceId]/page.tsx`: device page. Polls `/api/monitoring/[deviceId]` every 2s for live vitals and device status; loads `/api/patients/[id]`, `/api/patients/[id]/records` when the patient changes, and `/api/patients/[id]/readings?limit=100` every 5s. Shows patient details, live vitals tiles, recharts ECG waveform, reading history table, and clinical records. Back link is `/?tab=monitoring`.
- `patient-details-modal.tsx`: polls `/api/patients/[id]/readings?limit=30` and the patient every 2s (firmware sends 2 Hz), alerts every 5s. Shows live vitals cards (ECG HR, fused HR, RR, SpO2 + status, pulse, PI, rhythm label, arrhythmia flag, SQI, HR/pulse delta, contacts), buffered-packet warning, recharts ECG chart (plots 12-bit ADC values for tracker packets; first row is newest reading), reading log with ms time/task/fused HR, clinical records form/list, alerts, and profile with **Edit Details** form (`PATCH /api/patients/[id]`). The clinical record form adds records as field/value rows: pick a saved field or add a custom one, add or remove rows, and remove saved fields from the picker. New field names save automatically when a record is added. The Live Vitals tab also shows `AiAnalysisCard`.
- `ai-analysis-card.tsx`: fetches `GET /api/patients/[id]/analysis` when the patient, profile, or newest record changes; shows AI status badge, red/amber/green message, both model scores vs thresholds, fields used with sources, missing-field count, and a **Flag in Alerts** button (POST with `create_alert: true`) when flagged. It is used in the patient modal Live Vitals tab and on `/monitoring/[deviceId]` below Live Vitals.
- `alert-system.tsx`: polls `/api/alerts?acknowledged=false&limit=50` every 5s by default (options 5/10/30/60/300s); toasts with sonner, plays `/api/alert_sound` beep, optional browser notification. Acknowledges via `PATCH /api/alerts/[id]`.
- No auth anywhere. API routes are open; this is intentional for now.

## Python fixes in legacy scripts

- `HF_data/load_2.0.py`, `HF_data/load_csv_to_mysql.py`, `Pre_Process/data_prep_2.0.py`, `models/model_create_2.py` read `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` from env; they exit if `DB_PASSWORD` is unset. `model_create_2.py` resolves project root via `Path(__file__)` and uses `_2` model artifact names. Root `.env.example` covers these scripts only.
- Removed hard-coded password `405658` and hard-coded path `/media/ali/823E5A503E5A3D7B/DBMS project`.

## Conventions and pitfalls

- Do not use `any` (ESLint rule fails build). Add real types in `lib/type.ts` or `lib/store.ts`.
- Do not re-add `next/font` Google Fonts import; it fails offline. Use system fonts in `globals.css` / `layout.tsx`.
- Use `store.ts` helpers for all data access and `updateStore` for mutations; never keep a long-lived copy of data across requests.
- Keep old dataset files; user deferred old-data integration ("Ignore for it now, we will discuss it later").
- Git: `data/` and `.env*` are ignored under `FrontEnd/my-app`; root `.gitignore` ignores `HF_data/*.csv`, `Pre_Process/*.csv`, `*.zip`, `*.png`. Remote is `origin` (GitHub); push uses a fine-grained token with **Contents: Read and write** for this repo, or SSH.
- `patient-tracker/` is a separate Git repo. Edit it only when the user asks for tracker/gateway/firmware changes; it holds the gateway dashboard ("Doctor Frontend Link" settings) and the ESP32 firmware (posts to gateway + doctor frontend).
- No MySQL, Chrome, or E2E tools in the build environment. API tests can run with `next start` + curl + simulator.

## Open work / next steps

1. Open the dashboard in a browser and check the layout, ECG chart, alerts, record forms, and the new AI analysis card visually.
2. Improve the KEMU models with normal patient data or bigger datasets, and add live-reading features (heart rate, SpO2, ECG/PPG) to training so live device readings can feed the model too. Update `model_export.json` by rerunning `models/train_kemu_models.py`; keep the alias map in `src/lib/ai-features.ts` in sync if feature names change.
3. Later: move from JSON to MySQL if the user asks. `HF_data/pms_schema.sql` is the starting point; keep API response shapes the same so the UI does not change (new tracker fields would need columns).
4. Possible future work: use the KEMU telemedicine text data for a local LLM record summary/extraction model, auth/roles, real audio file for alerts, pruning old readings from `pms.json` (2 Hz fills it fast), pagination, tests, optional LFNS/fog status display if the user wants it on the doctor side.

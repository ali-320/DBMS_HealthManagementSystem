# For AI Models: Technical Handoff

This file is a concise technical map of the repo. Read it before you change code.

## Goal and current state

- The repo was converted from an old heart-disease dataset demo into a **PMS with IoT monitoring**.
- Stack: Next.js 15.4.6 (App Router), React 19, TypeScript 5, Tailwind 4, shadcn-style UI components, `recharts`, `sonner`.
- **Storage is a local JSON file, not a database.** `mysql2` was removed. Frontend code has no SQL. There are no DB env vars for the app.
- New code: `src/lib/store.ts` reads/writes `FrontEnd/my-app/data/pms.json` (folder is gitignored and created on demand).
- Device transport: HTTP `POST /api/ingest` with JSON. No MQTT, no WebSocket, no auth.
- Old dataset pipeline (`HF_data/*.py`, `Pre_Process/`, `models/`, old DB `ai_health_prototype_2`) is **intentionally left in place and untouched** except env-var/path fixes. Do not drop or modify old tables.
- `HF_data/pms_schema.sql` stays as a plan for a future MySQL database. The app does not use it.
- Working tree changes are **uncommitted** on branch `main`.
- Verification status:
  - `npm run build` in `FrontEnd/my-app` passes (compile, lint, typecheck, 7 static pages).
  - Runtime API flow was tested with `next start -p 3100`, curl, and `iot/simulate_device.py`: patient create, device register/patch/delete, ingest normal + `--abnormal`, alert dedupe, alert acknowledge, records add/list, patient patch/delete, 400 on 3 ECG samples, 404 on unknown device. All worked.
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
iot/
  simulate_device.py        Stdlib-only simulator for POST /api/ingest
docs/
  FOR_HUMANS.md, FOR_AI.md  This doc and the human guide
FrontEnd/my-app/
  src/lib/store.ts          JSON store: types, readStore, updateStore, nowIso, safeLimit
  src/lib/iot-alerts.ts     assessReading(reading) -> AlertRule[] (pure rule engine)
  src/lib/type.ts           Shared TS types: Patient, Device, VitalReading, AlertItem, ClinicalRecord
  src/lib/format.ts         Display formatters
  src/app/page.tsx          Dashboard: Patients / Alerts / Devices tabs, 15s polling
  src/app/layout.tsx        System fonts (no next/font Google Fonts; build works offline)
  src/app/api/...           Route handlers (see API contract)
  src/components/
    add-patient-dialog.tsx, patient-details-modal.tsx, alerts-panel.tsx,
    devices-panel.tsx, alert-system.tsx
    ui/*                    shadcn-style primitives
  data/pms.json             Runtime data file (created on first write, gitignored)
```

Deleted in the conversion (do not re-add): `src/lib/db.ts`, `.env.example`, `.env.local`, `api/anomalies/`, `api/patients/[id]/heart_data/`, `components/anomaly-monitor.tsx`, `components/vitals-dashboard.tsx`. References to them were removed.

## JSON store (`src/lib/store.ts`)

- File path: `path.join(process.cwd(), "data", "pms.json")` (Next runs with cwd = `FrontEnd/my-app`).
- Shape: `{ patients: PatientRow[], devices: DeviceRow[], readings: ReadingRow[], alerts: AlertRow[], records: ClinicalRecordRow[], counters: { patient, reading, alert, record } }`.
- IDs are incrementing numbers from `counters`; `normalize()` raises counters above existing max IDs to avoid collisions if the file is hand-edited.
- Timestamps are ISO strings (`new Date().toISOString()`); sorting uses string compare on ISO dates.
- `readStore()` loads the file (returns empty data if missing).
- `updateStore(mutator)` runs mutator inside a serialized write queue (stored on `globalThis.__pmsWriteQueue` to survive hot reload), then writes atomically via `pms.json.tmp` + `rename`. Use it for every mutation. Do not write the file directly.
- If `pms.json` is corrupt JSON, reads throw and routes return 500 with a server log; the file is not overwritten.
- ECG waveform is embedded in each `ReadingRow`: `ecg_samples: number[]`, `ecg_unit`, `ecg_sample_rate_hz`, `ecg_points`. There is no separate waveform table/array.
- No size cap on `readings` yet. Add pruning if long runs of the simulator or ESP32 fill the file.

### Row shapes

- `PatientRow`: `patient_id`, `full_name`, `age`, `gender` ("Male"|"Female"|"Other"|null), `phone`, `blood_group`, `address`, `medical_notes`, `created_at`, `updated_at`.
- `DeviceRow`: `device_id`, `device_name`, `patient_id` (null or patient), `status` ("online"|"offline"), `last_seen` (ISO or null), `created_at`. One device maps to at most one patient.
- `ReadingRow`: `reading_id`, `patient_id`, `device_id`, `recorded_at`, `heart_rate_bpm`, `rr_interval_ms`, `spo2`, `pulse_rate_bpm`, `perfusion_index`, `rhythm_class`, `signal_quality_index`, `leads_off`, `finger_detected`, ECG fields above, `created_at`.
- `AlertRow`: `alert_id`, `patient_id`, `reading_id` (number|null), `alert_type`, `severity` ("low"|"medium"|"high"), `message`, `details` (object|null), `acknowledged`, `created_at`.
- `ClinicalRecordRow`: `record_id`, `patient_id`, `doctor_name`, `record_type` (default "note"), `title`, `notes`, `created_at`.

## API contract

All handlers return JSON. Errors use `{ error: string }` with 400/404/500. GET routes set `export const dynamic = "force-dynamic"`. Dynamic route `params` is a `Promise` in Next 15 and must be awaited. No env vars or setup are needed.

- `GET /api/patients` — patients sorted newest first, with `reading_count`, `last_reading_at`, `active_alerts`, `device_id` (device with newest `last_seen` for that patient, or null).
- `POST /api/patients` — body: `full_name` (required), `age` (0-130), `gender`, `phone`, `blood_group`, `address`, `medical_notes`. Returns 201 `{ patient_id, full_name, message }`.
- `GET /api/patients/[id]` — patient fields plus `reading_count`, `active_alerts`, `devices` (`device_id`, `device_name`, `status`, `last_seen`, sorted by `last_seen` desc); 404 if not found.
- `PATCH /api/patients/[id]` — updates only sent fields among `full_name`, `age`, `gender`, `phone`, `blood_group`, `address`, `medical_notes`; 400 if no valid fields. `DELETE /api/patients/[id]` removes readings, alerts, records for the patient and sets assigned devices' `patient_id` to null.
- `GET /api/patients/[id]/readings?limit=20` — newest-first readings including `ecg_samples`, `ecg_unit`, `ecg_sample_rate_hz`, `ecg_points`. `limit` clamped by `safeLimit`.
- `GET /api/patients/[id]/records`, `POST /api/patients/[id]/records` — record fields: `doctor_name`, `record_type`, `title` (required), `notes`. Returns 201 `{ record_id, patient_id, message }`; 404 for unknown patient.
- `GET /api/alerts?acknowledged=false&patient_id=1&limit=50` — alerts newest first with `patient_name`. `acknowledged=true/false` exact filter; omit for all.
- `PATCH /api/alerts/[id]` — body optional `{ acknowledged?: boolean }` (default true). Returns 404 if not found.
- `GET /api/devices` — devices newest first with `patient_name`.
- `POST /api/devices` — body `{ device_id (required), device_name?, patient_id? }`. Upsert: existing device keeps old `device_name` if new name is empty/null, and `patient_id` is always overwritten (null unassigns). New devices start `status: "offline"`, `last_seen: null`. Unknown patient -> 404. Returns 201 `{ device_id, message: "Device saved" }`.
- `PATCH /api/devices/[device_id]` — body `{ device_name?, patient_id? }`; `patient_id: null` or `""` removes the assignment; unknown patient -> 404; 400 if no valid fields.
- `DELETE /api/devices/[device_id]` — removes the device and its readings; alerts that pointed at those readings get `reading_id: null`. 404 if not found.
- `POST /api/ingest` — device packet intake (below).
- `GET /api/alert_sound` — generated WAV beep for the alert sound.

## Ingest flow (`POST /api/ingest`)

1. Parse JSON object body; invalid JSON or non-object -> 400.
2. `device_id` required non-empty string -> else 400.
3. `ecg.samples` must be an array of exactly 48 finite numbers -> else 400 with message. `ecg.sample_rate_hz` defaults 250 (rounded); `ecg.unit` defaults "mV", trimmed to 16 chars.
4. `recorded_at` optional ISO date; invalid -> 400; missing -> server time. `patient_id` if sent must be an integer.
5. Inside `updateStore`:
   - Find device; unknown -> 404.
   - `patient_id` = body `patient_id` or device's assigned patient; none -> 400.
   - Check patient exists -> 404.
   - Append `ReadingRow` (booleans normalized with `toBool`, defaults `leads_off=false`, `finger_detected=true`; `ecg_points` = samples length).
   - Set device `status="online"`, `last_seen` = same timestamp.
   - Run `assessReading(reading)`; skip any `alert_type` already unacknowledged for the patient; append new `AlertRow`s; collect `alerts_created`.
6. Response 201: `{ message: "Reading stored", reading_id, waveform_id, patient_id, alerts_created }` where `waveform_id` equals `reading_id` (kept for compatibility; waveform is stored inside the reading).

## Alert rules (`src/lib/iot-alerts.ts`)

Pure function `assessReading(reading: IngestReading)` returns drafts `{ alert_type, severity, message, details }`. Checks run only when the related field is non-null (except leads_off/finger checks):

- `leads_off`: high.
- `low_signal_quality`: medium if SQI < 60.
- `heart_rate_high`: medium if HR > 120, high if HR > 150.
- `heart_rate_low`: medium if HR < 50, high if HR < 40.
- `rr_interval_long`: medium if > 1200 ms, high if > 1500 ms.
- `rr_interval_short`: medium if < 300 ms.
- `arrhythmia`: if rhythm is set and not normal ("normal sinus rhythm", "normal", "nsr", "sinus rhythm"); medium, or low when SQI < 60.
- `spo2_low` (only if finger detected): medium if < 94, high if < 90.
- `perfusion_low`: low if < 0.5.
- `finger_not_detected`: low if false.

Dedupe lives in the ingest route: an alert type is skipped while the patient has an unacknowledged alert of that type. After acknowledgment, the next matching reading creates a new alert.

## Frontend behavior

- `page.tsx`: polls `/api/patients`, `/api/alerts?limit=100`, `/api/devices` every 15s. Patients / Alerts / Devices tabs. Add patient dialog, patient details modal, alerts panel, devices panel.
- `patient-details-modal.tsx`: polls `/api/patients/[id]/readings?limit=20` and `/api/alerts?patient_id=...` every 5s; shows live vitals cards, recharts ECG waveform chart (first row is newest reading), readings table, clinical records form/list, alerts, and profile.
- `alert-system.tsx`: polls `/api/alerts?acknowledged=false&limit=50`; toasts with sonner, plays `/api/alert_sound` beep, optional browser notification. Acknowledges via `PATCH /api/alerts/[id]`.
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
- No MySQL, Chrome, or E2E tools in the build environment. API tests can run with `next start` + curl + simulator.

## Open work / next steps

1. Open the dashboard in a browser and check the layout, ECG chart, alerts, and record forms visually.
2. Later: move from JSON to MySQL if the user asks. `HF_data/pms_schema.sql` is the starting point; keep API response shapes the same so the UI does not change.
3. Later: integrate old dataset/AI models if the user asks. No login unless requested.
4. Possible future work: auth/roles, device offline timeout (status becomes `online` on ingest; nothing flips it back to `offline`), real audio file for alerts, pruning old readings from `pms.json`, pagination, tests.

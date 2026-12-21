import { mkdir, readFile, rename, writeFile } from "fs/promises"
import path from "path"

// Local JSON file store. No database is needed.
// Data is saved in <project>/data/pms.json.
// The file is created automatically on the first write.

export type Gender = "Male" | "Female" | "Other"

export interface PatientRow {
  patient_id: number
  full_name: string
  age: number | null
  gender: Gender | null
  phone: string | null
  blood_group: string | null
  address: string | null
  medical_notes: string | null
  created_at: string
  updated_at: string
}

export interface DeviceRow {
  device_id: string
  device_name: string | null
  patient_id: number | null
  status: "online" | "offline"
  last_seen: string | null
  created_at: string
}

export interface ReadingRow {
  reading_id: number
  patient_id: number
  device_id: string
  recorded_at: string
  heart_rate_bpm: number | null
  rr_interval_ms: number | null
  spo2: number | null
  pulse_rate_bpm: number | null
  perfusion_index: number | null
  rhythm_class: string | null
  signal_quality_index: number | null
  leads_off: boolean
  finger_detected: boolean
  // ECG waveform window sent by the ESP32 (48 points by default).
  ecg_samples: number[]
  ecg_unit: string
  ecg_sample_rate_hz: number
  ecg_points: number
  created_at: string
}

export interface AlertRow {
  alert_id: number
  patient_id: number
  reading_id: number | null
  alert_type: string
  severity: "low" | "medium" | "high"
  message: string
  details: Record<string, unknown> | null
  acknowledged: boolean
  created_at: string
}

export interface ClinicalRecordRow {
  record_id: number
  patient_id: number
  doctor_name: string | null
  record_type: string
  title: string
  notes: string | null
  created_at: string
}

export interface PmsData {
  patients: PatientRow[]
  devices: DeviceRow[]
  readings: ReadingRow[]
  alerts: AlertRow[]
  records: ClinicalRecordRow[]
  // Next ID to use for each collection.
  counters: {
    patient: number
    reading: number
    alert: number
    record: number
  }
}

const DATA_DIR = path.join(process.cwd(), "data")
const DATA_FILE = path.join(DATA_DIR, "pms.json")

function emptyData(): PmsData {
  return {
    patients: [],
    devices: [],
    readings: [],
    alerts: [],
    records: [],
    counters: { patient: 1, reading: 1, alert: 1, record: 1 },
  }
}

function nextCounter(current: number, ids: number[]): number {
  const valid = ids.filter((id) => Number.isFinite(id))
  return Math.max(current, ...valid.map((id) => id + 1))
}

// Fill missing parts and make sure counters never collide with existing rows.
function normalize(raw: Partial<PmsData>): PmsData {
  const base = emptyData()
  const data: PmsData = {
    patients: Array.isArray(raw.patients) ? raw.patients : [],
    devices: Array.isArray(raw.devices) ? raw.devices : [],
    readings: Array.isArray(raw.readings) ? raw.readings : [],
    alerts: Array.isArray(raw.alerts) ? raw.alerts : [],
    records: Array.isArray(raw.records) ? raw.records : [],
    counters: { ...base.counters, ...(raw.counters ?? {}) },
  }
  data.counters.patient = nextCounter(data.counters.patient, data.patients.map((p) => Number(p.patient_id)))
  data.counters.reading = nextCounter(data.counters.reading, data.readings.map((r) => Number(r.reading_id)))
  data.counters.alert = nextCounter(data.counters.alert, data.alerts.map((a) => Number(a.alert_id)))
  data.counters.record = nextCounter(data.counters.record, data.records.map((r) => Number(r.record_id)))
  return data
}

async function loadData(): Promise<PmsData> {
  await mkdir(DATA_DIR, { recursive: true })
  try {
    const text = await readFile(DATA_FILE, "utf8")
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Data file must contain a JSON object")
    }
    return normalize(parsed as Partial<PmsData>)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyData()
    }
    console.error("Error reading data file:", error)
    throw error
  }
}

async function saveData(data: PmsData): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true })
  const tempFile = `${DATA_FILE}.tmp`
  await writeFile(tempFile, JSON.stringify(data, null, 2), "utf8")
  await rename(tempFile, DATA_FILE)
}

// One write queue for the whole process, kept on globalThis so hot reload
// does not create a second queue. Writes run one at a time.
type StoreGlobal = typeof globalThis & { __pmsWriteQueue?: Promise<unknown> }

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const holder = globalThis as StoreGlobal
  const previous = holder.__pmsWriteQueue ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(task)
  holder.__pmsWriteQueue = run.catch(() => undefined)
  return run
}

// Read the current data (no lock needed, reads see complete files).
export async function readStore(): Promise<PmsData> {
  return loadData()
}

// Change data and save it atomically. Writes are serialized.
export function updateStore<T>(mutator: (data: PmsData) => T | Promise<T>): Promise<T> {
  return enqueue(async () => {
    const data = await loadData()
    const result = await mutator(data)
    await saveData(data)
    return result
  })
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function safeLimit(value: string | null, fallback = 50, max = 200): number {
  const parsed = Number.parseInt(value || String(fallback), 10)
  if (Number.isNaN(parsed) || parsed < 1) return fallback
  return Math.min(parsed, max)
}

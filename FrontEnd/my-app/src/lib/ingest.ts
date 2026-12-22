import { analyzeVitals } from "@/lib/clinical"
import { assessReading, type IngestReading } from "@/lib/iot-alerts"
import {
  nowIso,
  updateStore,
  type AlertRow,
  type DeviceRow,
  type PatientRow,
  type ReadingRow,
} from "@/lib/store"

// Accepts two packet shapes:
// 1. ESP32-S3 firmware packet from patient-tracker (nested "measurements").
// 2. Older flat packet from POST /api/ingest and iot/simulate_device.py.

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

function toBool(value: unknown, fallback: boolean): boolean {
  if (value === null || value === undefined) return fallback
  if (typeof value === "boolean") return value
  if (typeof value === "number") return value !== 0
  if (typeof value === "string") return ["1", "true", "yes", "on"].includes(value.toLowerCase())
  return fallback
}

function toText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

function toPositiveOrNull(value: unknown): number | null {
  const n = toNumberOrNull(value)
  return n !== null && n > 0 ? n : null
}

function parseWaveform(value: unknown, fieldName: string): { samples: number[] } | { error: string } {
  if (!Array.isArray(value)) {
    return { error: `${fieldName} must be an array of 48 numbers` }
  }
  if (value.length !== 48) {
    return { error: `${fieldName} must contain exactly 48 points, received ${value.length}` }
  }
  const samples = value.map((s) => (typeof s === "number" ? s : Number(s)))
  if (!samples.every((s) => Number.isFinite(s))) {
    return { error: `${fieldName} must contain only numbers` }
  }
  return { samples }
}

function parseRecordedAt(value: unknown): { recordedAt: string | null } | { error: string } {
  if (!value) return { recordedAt: null }
  const parsed = new Date(String(value))
  if (Number.isNaN(parsed.getTime())) {
    return { error: "recorded_at must be a valid ISO date" }
  }
  return { recordedAt: parsed.toISOString() }
}

const TASK_TYPES = ["ECG_ANALYSIS", "PULSE_SPO2_PROCESS", "VITALS_FUSION"]

interface NormalizedPacket {
  deviceId: string
  // Raw patient reference. Tracker firmware sends a string such as "PATIENT-8812".
  patientRef: unknown
  recordedAt: string | null
  fields: Omit<ReadingRow, "reading_id" | "patient_id" | "device_id" | "recorded_at" | "created_at">
  allowAutoProvision: boolean
}

export interface IngestResult {
  status: number
  body: Record<string, unknown>
}

function baseReadingFields(): NormalizedPacket["fields"] {
  return {
    heart_rate_bpm: null,
    heart_rate_fused_bpm: null,
    rr_interval_ms: null,
    spo2: null,
    spo2_status: null,
    pulse_rate_bpm: null,
    perfusion_index: null,
    rhythm_class: null,
    arrhythmia_detected: false,
    hr_pulse_delta_bpm: null,
    signal_quality_index: null,
    leads_off: false,
    finger_detected: true,
    request_id: null,
    task_type: null,
    device_timestamp_ms: null,
    t_device_ms: null,
    buffered_count: null,
    ecg_raw_adc: null,
    ecg_samples: [],
    ecg_unit: "mV",
    ecg_sample_rate_hz: 250,
    ecg_points: 0,
  }
}

function parseTrackerPacket(body: Record<string, unknown>): NormalizedPacket | { error: string; status: number } {
  const rawDevice = toText(body.device_id, 64)
  if (!rawDevice) {
    return { error: "device_id is required", status: 400 }
  }

  const measurements = body.measurements
  if (!measurements || typeof measurements !== "object" || Array.isArray(measurements)) {
    return { error: "measurements must be an object", status: 400 }
  }
  const m = measurements as Record<string, unknown>

  const wave = parseWaveform(m.ecg_sample_window, "measurements.ecg_sample_window")
  if ("error" in wave) {
    return { error: wave.error, status: 400 }
  }

  const date = parseRecordedAt(body.recorded_at)
  if ("error" in date) {
    return { error: date.error, status: 400 }
  }

  const ecgBpm = toNumberOrNull(m.instant_bpm)
  const rrMs = toNumberOrNull(m.ecg_rr_interval_ms)
  const leadsOff = toBool(m.leads_off_detected, false)
  const spo2SensorOnline = toBool(m.max30102_online, true)
  const fingerDetected = toBool(m.finger_detected, true)
  const pulseBpm = toNumberOrNull(m.pulse_bpm)
  const spo2 = toNumberOrNull(m.spo2_percent)
  const perfusionIndex = toNumberOrNull(m.perfusion_index)

  const analysis = analyzeVitals({
    ecgBpm,
    rrMs,
    leadsOff,
    ecgWave: wave.samples,
    spo2SensorOnline,
    fingerDetected,
    pulseBpm,
    spo2,
    perfusionIndex,
  })

  const rawTask = (toText(body.task_type, 30) ?? "ECG_ANALYSIS").toUpperCase()
  const taskType = TASK_TYPES.includes(rawTask) ? rawTask : "ECG_ANALYSIS"

  return {
    deviceId: rawDevice,
    patientRef: body.patient_id ?? null,
    recordedAt: date.recordedAt,
    allowAutoProvision: true,
    fields: {
      ...baseReadingFields(),
      // 0 bpm means "no R-peak yet" or "leads off". Store null so the
      // doctor UI and the alert rules do not treat it as a real pulse.
      heart_rate_bpm: !leadsOff && ecgBpm !== null && ecgBpm > 1 ? ecgBpm : null,
      heart_rate_fused_bpm: analysis.heartRateFusedBpm,
      rr_interval_ms: !leadsOff ? toPositiveOrNull(rrMs) : null,
      spo2: fingerDetected ? toPositiveOrNull(spo2) : null,
      spo2_status: analysis.spo2Status,
      pulse_rate_bpm: fingerDetected ? toPositiveOrNull(pulseBpm) : null,
      perfusion_index: fingerDetected ? toPositiveOrNull(perfusionIndex) : null,
      rhythm_class: analysis.rhythmClass,
      arrhythmia_detected: analysis.arrhythmiaDetected,
      hr_pulse_delta_bpm: analysis.hrPulseDeltaBpm,
      signal_quality_index: analysis.signalQualityIndex,
      leads_off: leadsOff,
      finger_detected: fingerDetected,
      request_id: toText(body.request_id, 64),
      task_type: taskType,
      device_timestamp_ms: toNumberOrNull(body.timestamp_ms),
      t_device_ms: toNumberOrNull(body.t_device_ms),
      buffered_count: toNumberOrNull(body.buffered_count),
      ecg_raw_adc: toNumberOrNull(m.ecg_raw_adc),
      ecg_samples: wave.samples,
      // Firmware decimates 250 Hz by 4 and sends 12-bit ADC counts (0..4095).
      ecg_unit: "ADC",
      ecg_sample_rate_hz: 62.5,
      ecg_points: wave.samples.length,
    },
  }
}

function parseLegacyPacket(body: Record<string, unknown>): NormalizedPacket | { error: string; status: number } {
  const rawDevice = toText(body.device_id, 64)
  if (!rawDevice) {
    return { error: "device_id is required", status: 400 }
  }

  const ecg =
    body.ecg && typeof body.ecg === "object" && !Array.isArray(body.ecg)
      ? (body.ecg as Record<string, unknown>)
      : null
  if (!ecg || !Array.isArray(ecg.samples)) {
    return { error: "ecg.samples must be an array of 48 numbers", status: 400 }
  }
  const wave = parseWaveform(ecg.samples, "ecg.samples")
  if ("error" in wave) {
    return { error: wave.error, status: 400 }
  }

  const date = parseRecordedAt(body.recorded_at)
  if ("error" in date) {
    return { error: date.error, status: 400 }
  }

  const bodyPatientId = toNumberOrNull(body.patient_id)
  if (bodyPatientId !== null && !Number.isInteger(bodyPatientId)) {
    return { error: "patient_id must be an integer", status: 400 }
  }

  const rhythmClass = toText(body.rhythm_class, 50)
  const normalRhythms = ["normal sinus rhythm", "normal", "nsr", "sinus rhythm", "normal_sinus_rhythm"]
  const arrhythmiaDetected = rhythmClass
    ? !normalRhythms.includes(rhythmClass.trim().toLowerCase())
    : false

  return {
    deviceId: rawDevice,
    patientRef: bodyPatientId,
    recordedAt: date.recordedAt,
    allowAutoProvision: false,
    fields: {
      ...baseReadingFields(),
      heart_rate_bpm: toNumberOrNull(body.heart_rate_bpm),
      rr_interval_ms: toNumberOrNull(body.rr_interval_ms),
      spo2: toNumberOrNull(body.spo2),
      pulse_rate_bpm: toNumberOrNull(body.pulse_rate_bpm),
      perfusion_index: toNumberOrNull(body.perfusion_index),
      rhythm_class: rhythmClass,
      arrhythmia_detected: arrhythmiaDetected,
      signal_quality_index: toNumberOrNull(body.signal_quality_index),
      leads_off: toBool(body.leads_off, false),
      finger_detected: toBool(body.finger_detected, true),
      ecg_samples: wave.samples,
      ecg_unit: toText(ecg.unit, 16) ?? "mV",
      ecg_sample_rate_hz: Math.round(toNumberOrNull(ecg.sample_rate_hz) ?? 250),
      ecg_points: wave.samples.length,
    },
  }
}

// Find the patient for a tracker packet. Match order:
// numeric patient id, patient_code, device assignment, then auto-create.
function resolveTrackerPatient(
  data: { patients: PatientRow[]; counters: { patient: number } },
  device: DeviceRow | undefined,
  ref: unknown,
  timestamp: string,
): PatientRow | null {
  const refText = ref === null || ref === undefined ? "" : String(ref).trim()

  if (typeof ref === "number" && Number.isInteger(ref)) {
    const byId = data.patients.find((p) => p.patient_id === ref)
    if (byId) return byId
  }
  if (refText && /^\d+$/.test(refText)) {
    const byId = data.patients.find((p) => p.patient_id === Number(refText))
    if (byId) return byId
  }
  if (refText) {
    const lower = refText.toLowerCase()
    const byCode = data.patients.find((p) => (p.patient_code ?? "").trim().toLowerCase() === lower)
    if (byCode) return byCode
  }
  if (device && device.patient_id !== null) {
    const assigned = data.patients.find((p) => p.patient_id === device.patient_id)
    if (assigned) return assigned
  }
  if (refText) {
    const row: PatientRow = {
      patient_id: data.counters.patient++,
      full_name: refText.slice(0, 100),
      patient_code: refText.slice(0, 50),
      age: null,
      gender: null,
      phone: null,
      blood_group: null,
      address: null,
      medical_notes: "Created automatically from device telemetry.",
      created_at: timestamp,
      updated_at: timestamp,
    }
    data.patients.push(row)
    return row
  }
  return null
}

type IngestOutcome =
  | { error: string; status: number }
  | {
      status: 201
      reading_id: number
      waveform_id: number
      patient_id: number
      device_id: string
      rhythm_class: string | null
      spo2_status: string | null
      alerts_created: string[]
    }

export async function storeTelemetryPacket(body: Record<string, unknown>): Promise<IngestResult> {
  const hasMeasurements = "measurements" in body
  const parsed = hasMeasurements ? parseTrackerPacket(body) : parseLegacyPacket(body)
  if ("error" in parsed) {
    return { status: parsed.status, body: { error: parsed.error } }
  }

  try {
    const outcome = await updateStore<IngestOutcome>((data) => {
      const timestamp = nowIso()
      const deviceId = parsed.deviceId

      let device = data.devices.find((d) => d.device_id === deviceId)
      if (!device) {
        if (!parsed.allowAutoProvision) {
          return {
            error: `Unknown device_id "${deviceId}". Register the device first.`,
            status: 404,
          }
        }
        device = {
          device_id: deviceId,
          device_name: null,
          patient_id: null,
          status: "offline",
          last_seen: null,
          created_at: timestamp,
        }
        data.devices.push(device)
      }

      let patientId: number
      if (parsed.allowAutoProvision) {
        const patient = resolveTrackerPatient(data, device, parsed.patientRef, timestamp)
        if (!patient) {
          return {
            error: "No patient linked to this device. Send patient_id or assign a patient to the device.",
            status: 400,
          }
        }
        patientId = patient.patient_id
      } else {
        const refId = typeof parsed.patientRef === "number" ? parsed.patientRef : null
        const patientIdFromBody = refId !== null && Number.isInteger(refId) ? refId : null
        const fallbackId = device.patient_id
        const candidate = patientIdFromBody ?? fallbackId
        if (candidate === null) {
          return {
            error: "No patient linked to this device. Assign a patient to the device or send patient_id.",
            status: 400,
          }
        }
        if (!data.patients.some((p) => p.patient_id === candidate)) {
          return { error: `Patient ${candidate} does not exist`, status: 404 }
        }
        patientId = candidate
      }

      device.patient_id = patientId
      device.status = "online"
      device.last_seen = timestamp

      const reading: ReadingRow = {
        ...parsed.fields,
        reading_id: data.counters.reading++,
        patient_id: patientId,
        device_id: deviceId,
        recorded_at: parsed.recordedAt ?? timestamp,
        created_at: timestamp,
      }
      data.readings.push(reading)

      // Run rule checks. Do not repeat an alert type that is still unacknowledged for this patient.
      const ruleInput: IngestReading = {
        patient_id: patientId,
        device_id: deviceId,
        heart_rate_bpm: reading.heart_rate_bpm,
        rr_interval_ms: reading.rr_interval_ms,
        spo2: reading.spo2,
        pulse_rate_bpm: reading.pulse_rate_bpm,
        perfusion_index: reading.perfusion_index,
        rhythm_class: reading.rhythm_class,
        signal_quality_index: reading.signal_quality_index,
        leads_off: reading.leads_off,
        finger_detected: reading.finger_detected,
        arrhythmia_detected: reading.arrhythmia_detected,
      }
      const activeTypes = new Set(
        data.alerts.filter((a) => a.patient_id === patientId && !a.acknowledged).map((a) => a.alert_type),
      )
      const createdAlerts: string[] = []
      for (const alert of assessReading(ruleInput)) {
        if (activeTypes.has(alert.alert_type)) continue
        const row: AlertRow = {
          alert_id: data.counters.alert++,
          patient_id: patientId,
          reading_id: reading.reading_id,
          alert_type: alert.alert_type,
          severity: alert.severity,
          message: alert.message,
          details: alert.details,
          acknowledged: false,
          created_at: timestamp,
        }
        data.alerts.push(row)
        activeTypes.add(alert.alert_type)
        createdAlerts.push(alert.alert_type)
      }

      return {
        status: 201,
        reading_id: reading.reading_id,
        waveform_id: reading.reading_id,
        patient_id: patientId,
        device_id: deviceId,
        rhythm_class: reading.rhythm_class,
        spo2_status: reading.spo2_status,
        alerts_created: createdAlerts,
      }
    })

    if ("error" in outcome) {
      return { status: outcome.status, body: { error: outcome.error } }
    }

    return {
      status: 201,
      body: {
        status: "OK",
        message: "Reading stored",
        reading_id: outcome.reading_id,
        waveform_id: outcome.waveform_id,
        patient_id: outcome.patient_id,
        device_id: outcome.device_id,
        rhythm: outcome.rhythm_class,
        rhythm_class: outcome.rhythm_class,
        spo2_status: outcome.spo2_status,
        alerts_created: outcome.alerts_created,
      },
    }
  } catch (error) {
    console.error("Error storing device reading:", error)
    return { status: 500, body: { error: "Failed to store reading" } }
  }
}

export async function parseJsonObject(
  request: Request,
): Promise<{ body: Record<string, unknown> } | { error: string }> {
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: "Request body must be a valid JSON object" }
    }
    return { body: parsed as Record<string, unknown> }
  } catch {
    return { error: "Request body must be valid JSON" }
  }
}

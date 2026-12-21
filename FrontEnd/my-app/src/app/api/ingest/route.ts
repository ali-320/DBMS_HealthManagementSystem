import { type NextRequest, NextResponse } from "next/server"
import { assessReading, type IngestReading } from "@/lib/iot-alerts"
import { nowIso, updateStore, type AlertRow, type ReadingRow } from "@/lib/store"

// POST /api/ingest
// Receives one packet from the ESP32 (or a gateway script) and saves it to the local JSON store.
// Body:
// {
//   "device_id": "ECG-001",
//   "patient_id": 1,                     // optional if the device is assigned to a patient
//   "recorded_at": "2026-12-20T12:00:00Z", // optional, defaults to server time
//   "heart_rate_bpm": 78,
//   "rr_interval_ms": 769,
//   "rhythm_class": "Normal Sinus Rhythm",
//   "signal_quality_index": 95,
//   "leads_off": false,
//   "spo2": 98,
//   "pulse_rate_bpm": 79,
//   "perfusion_index": 2.4,
//   "finger_detected": true,
//   "ecg": { "sample_rate_hz": 250, "unit": "mV", "samples": [ ... 48 numbers ... ] }
// }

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

type IngestOutcome =
  | { error: string; status: number }
  | {
      status: 201
      reading_id: number
      waveform_id: number
      patient_id: number
      alerts_created: string[]
    }

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Body must be a JSON object")
    }
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }

  const deviceId = typeof body.device_id === "string" ? body.device_id.trim() : ""
  if (!deviceId) {
    return NextResponse.json({ error: "device_id is required" }, { status: 400 })
  }

  // Validate the ECG window (48 decimated points from the 250 Hz sampling).
  const ecg =
    body.ecg && typeof body.ecg === "object" && !Array.isArray(body.ecg)
      ? (body.ecg as Record<string, unknown>)
      : null
  const samples = ecg && Array.isArray(ecg.samples) ? ecg.samples : null
  if (!ecg || !samples) {
    return NextResponse.json({ error: "ecg.samples must be an array of 48 numbers" }, { status: 400 })
  }
  if (samples.length !== 48) {
    return NextResponse.json(
      { error: `ecg.samples must contain exactly 48 points, received ${samples.length}` },
      { status: 400 },
    )
  }
  const numericSamples: number[] = samples.map((s: unknown) => (typeof s === "number" ? s : Number(s)))
  if (!numericSamples.every((s) => Number.isFinite(s))) {
    return NextResponse.json({ error: "ecg.samples must contain only numbers" }, { status: 400 })
  }

  let recordedAt: Date | null = null
  if (body.recorded_at) {
    const parsed = new Date(String(body.recorded_at))
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: "recorded_at must be a valid ISO date" }, { status: 400 })
    }
    recordedAt = parsed
  }

  const bodyPatientId = toNumberOrNull(body.patient_id)
  if (bodyPatientId !== null && !Number.isInteger(bodyPatientId)) {
    return NextResponse.json({ error: "patient_id must be an integer" }, { status: 400 })
  }

  const sampleRate = Math.round(toNumberOrNull(ecg.sample_rate_hz) ?? 250)
  const unit = typeof ecg.unit === "string" && ecg.unit.trim() ? ecg.unit.trim().slice(0, 16) : "mV"

  const readingFields: Omit<ReadingRow, "reading_id" | "recorded_at" | "ecg_samples" | "ecg_unit" | "ecg_sample_rate_hz" | "ecg_points" | "created_at"> = {
    patient_id: 0,
    device_id: deviceId,
    heart_rate_bpm: toNumberOrNull(body.heart_rate_bpm),
    rr_interval_ms: toNumberOrNull(body.rr_interval_ms),
    spo2: toNumberOrNull(body.spo2),
    pulse_rate_bpm: toNumberOrNull(body.pulse_rate_bpm),
    perfusion_index: toNumberOrNull(body.perfusion_index),
    rhythm_class: typeof body.rhythm_class === "string" ? body.rhythm_class.trim().slice(0, 50) : null,
    signal_quality_index: toNumberOrNull(body.signal_quality_index),
    leads_off: toBool(body.leads_off, false),
    finger_detected: toBool(body.finger_detected, true),
  }

  try {
    const outcome = await updateStore<IngestOutcome>((data) => {
      const device = data.devices.find((d) => d.device_id === deviceId)
      if (!device) {
        return { error: `Unknown device_id "${deviceId}". Register the device first.`, status: 404 }
      }

      const patientId = bodyPatientId ?? device.patient_id
      if (patientId === null) {
        return {
          error: "No patient linked to this device. Assign a patient to the device or send patient_id.",
          status: 400,
        }
      }

      if (!data.patients.some((p) => p.patient_id === patientId)) {
        return { error: `Patient ${patientId} does not exist`, status: 404 }
      }

      const timestamp = nowIso()
      const reading: ReadingRow = {
        ...readingFields,
        reading_id: data.counters.reading++,
        patient_id: patientId,
        recorded_at: recordedAt ? recordedAt.toISOString() : timestamp,
        ecg_samples: numericSamples,
        ecg_unit: unit,
        ecg_sample_rate_hz: sampleRate,
        ecg_points: numericSamples.length,
        created_at: timestamp,
      }
      data.readings.push(reading)

      // Mark the device as online.
      device.status = "online"
      device.last_seen = timestamp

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
        alerts_created: createdAlerts,
      }
    })

    if ("error" in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status })
    }

    return NextResponse.json(
      {
        message: "Reading stored",
        reading_id: outcome.reading_id,
        waveform_id: outcome.waveform_id,
        patient_id: outcome.patient_id,
        alerts_created: outcome.alerts_created,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("Error storing device reading:", error)
    return NextResponse.json({ error: "Failed to store reading" }, { status: 500 })
  }
}

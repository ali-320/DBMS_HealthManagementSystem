import { isDeviceOnline, type PmsData, type ReadingRow } from "@/lib/store"
import type { MonitoringDevice } from "@/lib/type"

// Build one monitoring entry per ESP32 device: online status, linked patient,
// and the newest reading for that device.
export function buildMonitoringDevices(data: PmsData): MonitoringDevice[] {
  const patientsById = new Map(data.patients.map((patient) => [patient.patient_id, patient]))
  const latestByDevice = new Map<string, ReadingRow>()

  for (const reading of data.readings) {
    const current = latestByDevice.get(reading.device_id)
    if (
      !current ||
      reading.recorded_at > current.recorded_at ||
      (reading.recorded_at === current.recorded_at && reading.reading_id > current.reading_id)
    ) {
      latestByDevice.set(reading.device_id, reading)
    }
  }

  return data.devices
    .map((device) => {
      const latest = latestByDevice.get(device.device_id) ?? null
      const patientId = device.patient_id ?? latest?.patient_id ?? null
      const patient = patientId !== null ? patientsById.get(patientId) ?? null : null

      return {
        device_id: device.device_id,
        device_name: device.device_name,
        patient_id: patient ? patient.patient_id : null,
        patient_name: patient ? patient.full_name : null,
        patient_code: patient ? patient.patient_code : null,
        status: isDeviceOnline(device.last_seen) ? ("online" as const) : ("offline" as const),
        last_seen: device.last_seen,
        created_at: device.created_at,
        latest_reading: latest,
      }
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "online" ? -1 : 1
      return (b.last_seen ?? "").localeCompare(a.last_seen ?? "") || a.device_id.localeCompare(b.device_id)
    })
}

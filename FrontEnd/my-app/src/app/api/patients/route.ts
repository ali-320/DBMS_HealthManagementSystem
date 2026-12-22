import { type NextRequest, NextResponse } from "next/server"
import { isDeviceOnline, nowIso, readStore, updateStore, type Gender, type PatientRow } from "@/lib/store"

export const dynamic = "force-dynamic"

// GET /api/patients
// Returns all patients with reading count, last reading time, active alerts, and device ID.
export async function GET() {
  try {
    const data = await readStore()

    const patients = data.patients
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.patient_id - a.patient_id)
      .map((patient) => {
        const readings = data.readings.filter((r) => r.patient_id === patient.patient_id)
        const lastReadingAt = readings.reduce<string | null>(
          (max, r) => (max === null || r.recorded_at > max ? r.recorded_at : max),
          null,
        )
        const activeAlerts = data.alerts.filter(
          (a) => a.patient_id === patient.patient_id && !a.acknowledged,
        ).length
        const latestDevice = data.devices
          .filter((d) => d.patient_id === patient.patient_id)
          .sort((a, b) => (b.last_seen ?? "").localeCompare(a.last_seen ?? ""))[0]

        return {
          ...patient,
          reading_count: readings.length,
          last_reading_at: lastReadingAt,
          active_alerts: activeAlerts,
          device_id: latestDevice ? latestDevice.device_id : null,
          device_online: latestDevice ? isDeviceOnline(latestDevice.last_seen) : false,
        }
      })

    return NextResponse.json(patients)
  } catch (error) {
    console.error("Error fetching patients:", error)
    return NextResponse.json({ error: "Failed to fetch patients" }, { status: 500 })
  }
}

// POST /api/patients
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const fullName = typeof body.full_name === "string" ? body.full_name.trim() : ""
    if (!fullName) {
      return NextResponse.json({ error: "full_name is required" }, { status: 400 })
    }

    const age = body.age === "" || body.age === null || body.age === undefined ? null : Number(body.age)
    if (age !== null && (!Number.isFinite(age) || age < 0 || age > 130)) {
      return NextResponse.json({ error: "age must be between 0 and 130" }, { status: 400 })
    }

    const gender: Gender | null = ["Male", "Female", "Other"].includes(body.gender) ? body.gender : null
    const patientCode =
      typeof body.patient_code === "string" && body.patient_code.trim()
        ? body.patient_code.trim().slice(0, 50)
        : null
    const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim().slice(0, 30) : null
    const bloodGroup =
      typeof body.blood_group === "string" && body.blood_group.trim() ? body.blood_group.trim().slice(0, 5) : null
    const address =
      typeof body.address === "string" && body.address.trim() ? body.address.trim().slice(0, 255) : null
    const medicalNotes =
      typeof body.medical_notes === "string" && body.medical_notes.trim() ? body.medical_notes.trim() : null

    type PatientOutcome = { error: string; status: number } | { patient: PatientRow }

    const outcome = await updateStore<PatientOutcome>((data) => {
      if (patientCode) {
        const lower = patientCode.toLowerCase()
        const clash = data.patients.find((p) => (p.patient_code ?? "").trim().toLowerCase() === lower)
        if (clash) {
          return { error: `patient_code "${patientCode}" is already used by patient ${clash.patient_id}`, status: 409 }
        }
      }
      const timestamp = nowIso()
      const row: PatientRow = {
        patient_id: data.counters.patient++,
        full_name: fullName,
        patient_code: patientCode,
        age,
        gender,
        phone,
        blood_group: bloodGroup,
        address,
        medical_notes: medicalNotes,
        created_at: timestamp,
        updated_at: timestamp,
      }
      data.patients.push(row)
      return { patient: row }
    })

    if ("error" in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status })
    }

    return NextResponse.json(
      {
        patient_id: outcome.patient.patient_id,
        full_name: outcome.patient.full_name,
        message: "Patient created successfully",
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("Error creating patient:", error)
    return NextResponse.json({ error: "Failed to create patient" }, { status: 500 })
  }
}

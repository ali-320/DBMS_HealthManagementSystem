import { type NextRequest, NextResponse } from "next/server"
import { isDeviceOnline, nowIso, readStore, updateStore, type Gender } from "@/lib/store"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const dynamic = "force-dynamic"

// GET /api/patients/[id]
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const data = await readStore()
    const patient = data.patients.find((p) => p.patient_id === patientId)
    if (!patient) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }

    const readingCount = data.readings.filter((r) => r.patient_id === patientId).length
    const activeAlerts = data.alerts.filter((a) => a.patient_id === patientId && !a.acknowledged).length
    const devices = data.devices
      .filter((d) => d.patient_id === patientId)
      .sort((a, b) => (b.last_seen ?? "").localeCompare(a.last_seen ?? ""))
      .map((d) => ({
        device_id: d.device_id,
        device_name: d.device_name,
        status: isDeviceOnline(d.last_seen) ? ("online" as const) : ("offline" as const),
        last_seen: d.last_seen,
      }))

    return NextResponse.json({
      ...patient,
      reading_count: readingCount,
      active_alerts: activeAlerts,
      devices,
    })
  } catch (error) {
    console.error("Error fetching patient:", error)
    return NextResponse.json({ error: "Failed to fetch patient" }, { status: 500 })
  }
}

// PATCH /api/patients/[id]
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const body = await request.json()

    interface PatientUpdate {
      full_name?: string
      patient_code?: string | null
      age?: number | null
      gender?: Gender | null
      phone?: string | null
      blood_group?: string | null
      address?: string | null
      medical_notes?: string | null
    }

    const update: PatientUpdate = {}
    if (typeof body.full_name === "string" && body.full_name.trim()) {
      update.full_name = body.full_name.trim()
    }
    if (body.patient_code !== undefined) {
      update.patient_code =
        typeof body.patient_code === "string" && body.patient_code.trim()
          ? body.patient_code.trim().slice(0, 50)
          : null
    }
    if (body.age !== undefined) {
      const age = body.age === "" || body.age === null ? null : Number(body.age)
      if (age !== null && (!Number.isFinite(age) || age < 0 || age > 130)) {
        return NextResponse.json({ error: "age must be between 0 and 130" }, { status: 400 })
      }
      update.age = age
    }
    if (body.gender !== undefined) {
      update.gender = ["Male", "Female", "Other"].includes(body.gender) ? (body.gender as Gender) : null
    }
    if (body.phone !== undefined) {
      update.phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim().slice(0, 30) : null
    }
    if (body.blood_group !== undefined) {
      update.blood_group =
        typeof body.blood_group === "string" && body.blood_group.trim() ? body.blood_group.trim().slice(0, 5) : null
    }
    if (body.address !== undefined) {
      update.address =
        typeof body.address === "string" && body.address.trim() ? body.address.trim().slice(0, 255) : null
    }
    if (body.medical_notes !== undefined) {
      update.medical_notes =
        typeof body.medical_notes === "string" && body.medical_notes.trim() ? body.medical_notes.trim() : null
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 })
    }

    type PatchOutcome =
      | { found: false }
      | { found: true }
      | { found: true; error: string; status: number }

    const outcome = await updateStore<PatchOutcome>((data) => {
      const patient = data.patients.find((p) => p.patient_id === patientId)
      if (!patient) return { found: false }
      if (update.patient_code) {
        const lower = update.patient_code.toLowerCase()
        const clash = data.patients.find(
          (p) => p.patient_id !== patientId && (p.patient_code ?? "").trim().toLowerCase() === lower,
        )
        if (clash) {
          return {
            found: true,
            error: `patient_code "${update.patient_code}" is already used by patient ${clash.patient_id}`,
            status: 409,
          }
        }
      }
      Object.assign(patient, update)
      patient.updated_at = nowIso()
      return { found: true }
    })

    if (!outcome.found) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }
    if ("error" in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status })
    }

    return NextResponse.json({ message: "Patient updated" })
  } catch (error) {
    console.error("Error updating patient:", error)
    return NextResponse.json({ error: "Failed to update patient" }, { status: 500 })
  }
}

// DELETE /api/patients/[id]
// Removes the patient, their readings, alerts, and clinical records.
// Devices assigned to the patient become unassigned.
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const found = await updateStore((data) => {
      const index = data.patients.findIndex((p) => p.patient_id === patientId)
      if (index === -1) return false
      data.patients.splice(index, 1)
      data.readings = data.readings.filter((r) => r.patient_id !== patientId)
      data.alerts = data.alerts.filter((a) => a.patient_id !== patientId)
      data.records = data.records.filter((r) => r.patient_id !== patientId)
      for (const device of data.devices) {
        if (device.patient_id === patientId) device.patient_id = null
      }
      return true
    })

    if (!found) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }

    return NextResponse.json({ message: "Patient deleted" })
  } catch (error) {
    console.error("Error deleting patient:", error)
    return NextResponse.json({ error: "Failed to delete patient" }, { status: 500 })
  }
}

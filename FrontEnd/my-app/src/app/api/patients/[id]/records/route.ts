import { type NextRequest, NextResponse } from "next/server"
import { nowIso, readStore, updateStore, type ClinicalRecordRow } from "@/lib/store"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const dynamic = "force-dynamic"

// GET /api/patients/[id]/records
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const data = await readStore()
    const records = data.records
      .filter((r) => r.patient_id === patientId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.record_id - a.record_id)
      .map((r) => ({
        record_id: r.record_id,
        patient_id: r.patient_id,
        doctor_name: r.doctor_name,
        record_type: r.record_type,
        title: r.title,
        notes: r.notes,
        created_at: r.created_at,
      }))

    return NextResponse.json(records)
  } catch (error) {
    console.error("Error fetching clinical records:", error)
    return NextResponse.json({ error: "Failed to fetch records" }, { status: 500 })
  }
}

// POST /api/patients/[id]/records
// Body: { doctor_name, record_type, title, notes }
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const body = await request.json()
    const title = typeof body.title === "string" ? body.title.trim() : ""
    if (!title) {
      return NextResponse.json({ error: "title is required" }, { status: 400 })
    }

    const doctorName =
      typeof body.doctor_name === "string" && body.doctor_name.trim() ? body.doctor_name.trim().slice(0, 100) : null
    const recordType =
      typeof body.record_type === "string" && body.record_type.trim()
        ? body.record_type.trim().slice(0, 50)
        : "note"
    const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null

    const outcome = await updateStore((data) => {
      if (!data.patients.some((p) => p.patient_id === patientId)) {
        return { found: false as const }
      }
      const row: ClinicalRecordRow = {
        record_id: data.counters.record++,
        patient_id: patientId,
        doctor_name: doctorName,
        record_type: recordType,
        title: title.slice(0, 150),
        notes,
        created_at: nowIso(),
      }
      data.records.push(row)
      return { found: true as const, record_id: row.record_id }
    })

    if (!outcome.found) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }

    return NextResponse.json(
      {
        record_id: outcome.record_id,
        patient_id: patientId,
        message: "Record added",
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("Error adding clinical record:", error)
    return NextResponse.json({ error: "Failed to add record" }, { status: 500 })
  }
}

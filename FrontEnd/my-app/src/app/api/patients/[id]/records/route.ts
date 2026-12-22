import { type NextRequest, NextResponse } from "next/server"
import { nowIso, readStore, updateStore, type ClinicalRecordRow, type RecordFieldValue } from "@/lib/store"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const dynamic = "force-dynamic"

const MAX_FIELDS = 50
const MAX_FIELD_NAME = 60
const MAX_FIELD_VALUE = 2000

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
        title: r.title ?? null,
        notes: r.notes ?? null,
        fields: Array.isArray(r.fields) ? r.fields.map((f) => ({ name: f.name, value: f.value })) : [],
        created_at: r.created_at,
      }))

    return NextResponse.json(records)
  } catch (error) {
    console.error("Error fetching clinical records:", error)
    return NextResponse.json({ error: "Failed to fetch records" }, { status: 500 })
  }
}

// POST /api/patients/[id]/records
// Body: { doctor_name?, record_type?, title?, notes?, fields?: [{ name, value }] }
// Old callers may send title/notes only. New field names are saved to
// record_fields so they appear in the field picker for later records.
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const body = await request.json()
    const rawFields: unknown[] = Array.isArray(body.fields) ? body.fields : []
    if (rawFields.length > MAX_FIELDS) {
      return NextResponse.json({ error: `A record can have at most ${MAX_FIELDS} fields` }, { status: 400 })
    }

    const fields: RecordFieldValue[] = []
    const fieldKeys = new Set<string>()
    for (const item of rawFields) {
      if (!item || typeof item !== "object") continue
      const entry = item as { name?: unknown; value?: unknown }
      const name = typeof entry.name === "string" ? entry.name.trim().slice(0, MAX_FIELD_NAME) : ""
      const value = typeof entry.value === "string" ? entry.value.trim() : ""
      if (!name && !value) continue // skip blank rows
      if (!name) {
        return NextResponse.json({ error: "Every field value needs a field name" }, { status: 400 })
      }
      if (!value) {
        return NextResponse.json({ error: `Enter a value for "${name}"` }, { status: 400 })
      }
      if (value.length > MAX_FIELD_VALUE) {
        return NextResponse.json(
          { error: `Value for "${name}" is too long (max ${MAX_FIELD_VALUE} characters)` },
          { status: 400 },
        )
      }
      const key = name.toLowerCase()
      if (fieldKeys.has(key)) {
        return NextResponse.json({ error: `Field "${name}" is added more than once` }, { status: 400 })
      }
      fieldKeys.add(key)
      fields.push({ name, value })
    }

    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 150) : null
    const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null
    if (fields.length === 0 && !title && !notes) {
      return NextResponse.json({ error: "Add at least one field and value" }, { status: 400 })
    }

    const doctorName =
      typeof body.doctor_name === "string" && body.doctor_name.trim() ? body.doctor_name.trim().slice(0, 100) : null
    const recordType =
      typeof body.record_type === "string" && body.record_type.trim()
        ? body.record_type.trim().slice(0, 50)
        : "note"

    type AddOutcome = { found: false } | { found: true; record_id: number; record_fields: string[] }

    const outcome = await updateStore<AddOutcome>((data) => {
      if (!data.patients.some((p) => p.patient_id === patientId)) {
        return { found: false }
      }

      for (const field of fields) {
        const key = field.name.toLowerCase()
        if (!data.record_fields.some((saved) => saved.toLowerCase() === key)) {
          data.record_fields.push(field.name)
        }
      }

      const row: ClinicalRecordRow = {
        record_id: data.counters.record++,
        patient_id: patientId,
        doctor_name: doctorName,
        record_type: recordType,
        title,
        notes,
        fields,
        created_at: nowIso(),
      }
      data.records.push(row)
      return { found: true, record_id: row.record_id, record_fields: [...data.record_fields] }
    })

    if (!outcome.found) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }

    return NextResponse.json(
      {
        record_id: outcome.record_id,
        patient_id: patientId,
        message: "Record added",
        record_fields: outcome.record_fields,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("Error adding clinical record:", error)
    return NextResponse.json({ error: "Failed to add record" }, { status: 500 })
  }
}

import { type NextRequest, NextResponse } from "next/server"
import { readStore, safeLimit } from "@/lib/store"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const dynamic = "force-dynamic"

// GET /api/patients/[id]/readings?limit=20
// Returns the newest vital readings for a patient, including the ECG window.
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const { searchParams } = new URL(request.url)
    const limit = safeLimit(searchParams.get("limit"), 20, 100)

    const data = await readStore()
    const readings = data.readings
      .filter((r) => r.patient_id === patientId)
      .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at) || b.reading_id - a.reading_id)
      .slice(0, limit)

    return NextResponse.json(readings)
  } catch (error) {
    console.error("Error fetching readings:", error)
    return NextResponse.json({ error: "Failed to fetch readings" }, { status: 500 })
  }
}

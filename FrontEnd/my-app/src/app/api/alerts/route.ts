import { type NextRequest, NextResponse } from "next/server"
import { readStore, safeLimit } from "@/lib/store"

export const dynamic = "force-dynamic"

// GET /api/alerts?acknowledged=false&patient_id=1&limit=50
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const acknowledged = searchParams.get("acknowledged")
    const patientIdParam = searchParams.get("patient_id")
    const limit = safeLimit(searchParams.get("limit"), 50, 200)

    let patientId: number | null = null
    if (patientIdParam !== null) {
      patientId = Number(patientIdParam)
      if (!Number.isInteger(patientId)) {
        return NextResponse.json({ error: "Invalid patient_id" }, { status: 400 })
      }
    }

    const data = await readStore()
    const names = new Map(data.patients.map((p) => [p.patient_id, p.full_name]))

    const alerts = data.alerts
      .filter((a) => {
        if (acknowledged !== null && a.acknowledged !== (acknowledged === "true")) return false
        if (patientId !== null && a.patient_id !== patientId) return false
        return true
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.alert_id - a.alert_id)
      .slice(0, limit)
      .map((a) => ({
        ...a,
        patient_name: names.get(a.patient_id) ?? null,
      }))

    return NextResponse.json(alerts)
  } catch (error) {
    console.error("Error fetching alerts:", error)
    return NextResponse.json({ error: "Failed to fetch alerts" }, { status: 500 })
  }
}

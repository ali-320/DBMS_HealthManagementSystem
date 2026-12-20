import { type NextRequest, NextResponse } from "next/server"
import { executeQuery } from "@/lib/db"

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const acknowledged = searchParams.get("acknowledged")
    const limit = Number.parseInt(searchParams.get("limit") || "50")

    let whereClause = ""
    const params: any[] = []

    if (acknowledged !== null) {
      whereClause = "WHERE aa.acknowledged = ?"
      params.push(acknowledged === "true" ? 1 : 0)
    }

    const anomalies = await executeQuery(
      `
      SELECT aa.alert_id, aa.patient_id, aa.model_id, aa.timestamp as detected_at, 
             aa.anomaly_score, aa.details, aa.acknowledged,
             mr.model_name, mr.version,
             p.p_name as patient_name
      FROM anomaly_alerts aa
      JOIN model_registry mr ON aa.model_id = mr.model_id
      JOIN patients p ON aa.patient_id = p.patient_id
      ${whereClause}
      ORDER BY aa.timestamp DESC
      LIMIT ?
    `,
      [...params, limit],
    )

    return NextResponse.json(anomalies)
  } catch (error) {
    console.error("Error fetching anomalies:", error)
    return NextResponse.json({ error: "Failed to fetch anomalies" }, { status: 500 })
  }
}

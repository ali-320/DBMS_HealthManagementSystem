import { type NextRequest, NextResponse } from "next/server"
import { executeQuery } from "@/lib/db"

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const anomalyId = params.id
    const body = await request.json()
    const { acknowledged } = body

    const acknowledgedValue = acknowledged ? 1 : 0

    await executeQuery("UPDATE anomaly_alerts SET acknowledged = ? WHERE alert_id = ?", [acknowledgedValue, anomalyId])

    return NextResponse.json({ message: "Anomaly status updated successfully" })
  } catch (error) {
    console.error("Error updating anomaly status:", error)
    return NextResponse.json({ error: "Failed to update anomaly status" }, { status: 500 })
  }
}

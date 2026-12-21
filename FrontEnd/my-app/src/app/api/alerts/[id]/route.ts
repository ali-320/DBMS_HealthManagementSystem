import { type NextRequest, NextResponse } from "next/server"
import { updateStore } from "@/lib/store"

interface RouteContext {
  params: Promise<{ id: string }>
}

// PATCH /api/alerts/[id]
// Body: { acknowledged?: boolean }  (default true)
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const alertId = Number(id)
    if (!Number.isInteger(alertId)) {
      return NextResponse.json({ error: "Invalid alert id" }, { status: 400 })
    }

    const body = await request.json()
    const acknowledged = body.acknowledged === undefined ? true : Boolean(body.acknowledged)

    const found = await updateStore((data) => {
      const alert = data.alerts.find((a) => a.alert_id === alertId)
      if (!alert) return false
      alert.acknowledged = acknowledged
      return true
    })

    if (!found) {
      return NextResponse.json({ error: "Alert not found" }, { status: 404 })
    }

    return NextResponse.json({ message: "Alert updated" })
  } catch (error) {
    console.error("Error updating alert:", error)
    return NextResponse.json({ error: "Failed to update alert" }, { status: 500 })
  }
}

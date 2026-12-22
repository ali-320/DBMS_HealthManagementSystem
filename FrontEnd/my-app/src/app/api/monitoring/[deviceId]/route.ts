import { type NextRequest, NextResponse } from "next/server"
import { readStore } from "@/lib/store"
import { buildMonitoringDevices } from "@/lib/monitoring"

interface RouteContext {
  params: Promise<{ deviceId: string }>
}

export const dynamic = "force-dynamic"

// GET /api/monitoring/[deviceId]
// Returns one device with online status, linked patient, and latest reading.
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { deviceId: rawDeviceId } = await context.params
    let deviceId = rawDeviceId
    try {
      deviceId = decodeURIComponent(rawDeviceId)
    } catch {
      // Keep the raw value when it is not valid percent-encoding.
    }

    const data = await readStore()
    const device = buildMonitoringDevices(data).find((item) => item.device_id === deviceId)
    if (!device) {
      return NextResponse.json({ error: "Device not found" }, { status: 404 })
    }

    return NextResponse.json(device)
  } catch (error) {
    console.error("Error fetching monitoring device:", error)
    return NextResponse.json({ error: "Failed to fetch monitoring device" }, { status: 500 })
  }
}

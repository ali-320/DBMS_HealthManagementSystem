import { NextResponse } from "next/server"
import { readStore } from "@/lib/store"
import { buildMonitoringDevices } from "@/lib/monitoring"

export const dynamic = "force-dynamic"

// GET /api/monitoring
// Returns every ESP32 device with online status, linked patient, and latest reading.
export async function GET() {
  try {
    const data = await readStore()
    return NextResponse.json(buildMonitoringDevices(data))
  } catch (error) {
    console.error("Error fetching monitoring devices:", error)
    return NextResponse.json({ error: "Failed to fetch monitoring devices" }, { status: 500 })
  }
}

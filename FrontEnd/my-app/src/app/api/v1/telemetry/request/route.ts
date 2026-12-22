import { type NextRequest, NextResponse } from "next/server"
import { parseJsonObject, storeTelemetryPacket } from "@/lib/ingest"

// POST /api/v1/telemetry/request
// Endpoint for the ESP32-S3 firmware in patient-tracker. The firmware sends a
// JSON packet every 500 ms with nested "measurements" and a 48-point
// "ecg_sample_window". This route uses the same storage and alert logic as
// POST /api/ingest, and returns a short ACK to the device.

export async function POST(request: NextRequest) {
  const parsed = await parseJsonObject(request)
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const result = await storeTelemetryPacket(parsed.body)
  return NextResponse.json(result.body, { status: result.status })
}

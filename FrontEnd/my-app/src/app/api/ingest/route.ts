import { type NextRequest, NextResponse } from "next/server"
import { parseJsonObject, storeTelemetryPacket } from "@/lib/ingest"

// POST /api/ingest
// Receives one packet from the ESP32-S3 or a gateway script and saves it to the local JSON store.
// Accepts the nested ESP32-S3 packet format (measurements.ecg_sample_window) and the older
// flat packet format (ecg.samples). See README.md for the full packet example.

export async function POST(request: NextRequest) {
  const parsed = await parseJsonObject(request)
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const result = await storeTelemetryPacket(parsed.body)
  return NextResponse.json(result.body, { status: result.status })
}

import { type NextRequest, NextResponse } from "next/server"
import { isDeviceOnline, nowIso, readStore, updateStore, type DeviceRow } from "@/lib/store"

export const dynamic = "force-dynamic"

// GET /api/devices
export async function GET() {
  try {
    const data = await readStore()
    const names = new Map(data.patients.map((p) => [p.patient_id, p.full_name]))

    const devices = data.devices
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((d) => ({
        ...d,
        status: isDeviceOnline(d.last_seen) ? ("online" as const) : ("offline" as const),
        patient_name: d.patient_id !== null ? names.get(d.patient_id) ?? null : null,
      }))

    return NextResponse.json(devices)
  } catch (error) {
    console.error("Error fetching devices:", error)
    return NextResponse.json({ error: "Failed to fetch devices" }, { status: 500 })
  }
}

// POST /api/devices
// Register a new device, or update it if the device_id already exists.
// Body: { device_id, device_name, patient_id }
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const deviceId = typeof body.device_id === "string" ? body.device_id.trim() : ""
    if (!deviceId) {
      return NextResponse.json({ error: "device_id is required" }, { status: 400 })
    }

    const deviceName =
      typeof body.device_name === "string" && body.device_name.trim()
        ? body.device_name.trim().slice(0, 100)
        : null

    let patientId: number | null = null
    if (body.patient_id !== undefined && body.patient_id !== null && body.patient_id !== "") {
      patientId = Number(body.patient_id)
      if (!Number.isInteger(patientId)) {
        return NextResponse.json({ error: "patient_id must be an integer" }, { status: 400 })
      }
    }

    type DeviceOutcome = { error: string; status: number } | { status: 201 }

    const outcome = await updateStore<DeviceOutcome>((data) => {
      if (patientId !== null && !data.patients.some((p) => p.patient_id === patientId)) {
        return { error: `Patient ${patientId} does not exist`, status: 404 }
      }

      const id = deviceId.slice(0, 64)
      const existing = data.devices.find((d) => d.device_id === id)
      if (existing) {
        if (deviceName !== null) existing.device_name = deviceName
        existing.patient_id = patientId
      } else {
        const row: DeviceRow = {
          device_id: id,
          device_name: deviceName,
          patient_id: patientId,
          status: "offline",
          last_seen: null,
          created_at: nowIso(),
        }
        data.devices.push(row)
      }
      return { status: 201 }
    })

    if ("error" in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status })
    }

    return NextResponse.json({ device_id: deviceId, message: "Device saved" }, { status: 201 })
  } catch (error) {
    console.error("Error saving device:", error)
    return NextResponse.json({ error: "Failed to save device" }, { status: 500 })
  }
}

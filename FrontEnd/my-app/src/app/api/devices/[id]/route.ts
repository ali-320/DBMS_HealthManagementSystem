import { type NextRequest, NextResponse } from "next/server"
import { updateStore } from "@/lib/store"

interface RouteContext {
  params: Promise<{ id: string }>
}

// PATCH /api/devices/[device_id]
// Body: { device_name, patient_id }  (patient_id: null removes the assignment)
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const deviceId = decodeURIComponent(id)
    const body = await request.json()

    const hasName = body.device_name !== undefined
    const hasPatient = body.patient_id !== undefined
    if (!hasName && !hasPatient) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 })
    }

    const deviceName =
      typeof body.device_name === "string" && body.device_name.trim()
        ? body.device_name.trim().slice(0, 100)
        : null

    let patientId: number | null = null
    if (hasPatient && body.patient_id !== null && body.patient_id !== "") {
      patientId = Number(body.patient_id)
      if (!Number.isInteger(patientId)) {
        return NextResponse.json({ error: "patient_id must be an integer or null" }, { status: 400 })
      }
    }

    type DeviceOutcome = { error: string; status: number } | { status: 200 }

    const outcome = await updateStore<DeviceOutcome>((data) => {
      const device = data.devices.find((d) => d.device_id === deviceId)
      if (!device) {
        return { error: "Device not found", status: 404 }
      }
      if (hasPatient && patientId !== null && !data.patients.some((p) => p.patient_id === patientId)) {
        return { error: `Patient ${patientId} does not exist`, status: 404 }
      }
      if (hasName) device.device_name = deviceName
      if (hasPatient) device.patient_id = patientId
      return { status: 200 }
    })

    if ("error" in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status })
    }

    return NextResponse.json({ message: "Device updated" })
  } catch (error) {
    console.error("Error updating device:", error)
    return NextResponse.json({ error: "Failed to update device" }, { status: 500 })
  }
}

// DELETE /api/devices/[device_id]
// Removes the device and its readings. Alerts stay, but lose their reading link.
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const deviceId = decodeURIComponent(id)

    const found = await updateStore((data) => {
      const index = data.devices.findIndex((d) => d.device_id === deviceId)
      if (index === -1) return false
      data.devices.splice(index, 1)
      const removedReadingIds = new Set(
        data.readings.filter((r) => r.device_id === deviceId).map((r) => r.reading_id),
      )
      data.readings = data.readings.filter((r) => r.device_id !== deviceId)
      for (const alert of data.alerts) {
        if (alert.reading_id !== null && removedReadingIds.has(alert.reading_id)) {
          alert.reading_id = null
        }
      }
      return true
    })

    if (!found) {
      return NextResponse.json({ error: "Device not found" }, { status: 404 })
    }

    return NextResponse.json({ message: "Device deleted" })
  } catch (error) {
    console.error("Error deleting device:", error)
    return NextResponse.json({ error: "Failed to delete device" }, { status: 500 })
  }
}

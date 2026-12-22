"use client"

import type React from "react"
import { useState } from "react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Cpu, Plus, Trash2, Wifi, WifiOff } from "lucide-react"
import type { Device, Patient } from "@/lib/type"
import { formatDateTime } from "@/lib/format"

interface DevicesPanelProps {
  devices: Device[]
  patients: Patient[]
  onRefresh: () => void
}

export function DevicesPanel({ devices, patients, onRefresh }: DevicesPanelProps) {
  const [deviceId, setDeviceId] = useState("")
  const [deviceName, setDeviceName] = useState("")
  const [patientId, setPatientId] = useState("none")
  const [saving, setSaving] = useState(false)

  const registerDevice = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!deviceId.trim()) {
      toast.error("Device ID is required")
      return
    }
    setSaving(true)
    try {
      const response = await fetch("/api/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_id: deviceId.trim(),
          device_name: deviceName.trim(),
          patient_id: patientId === "none" ? null : Number(patientId),
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Failed to save device")
      toast.success("Device saved", { description: `${deviceId.trim()} is ready to receive data.` })
      setDeviceId("")
      setDeviceName("")
      setPatientId("none")
      onRefresh()
    } catch (error) {
      console.error("Error saving device:", error)
      toast.error("Error", { description: error instanceof Error ? error.message : "Failed to save device" })
    } finally {
      setSaving(false)
    }
  }

  const assignPatient = async (id: string, value: string) => {
    try {
      const response = await fetch(`/api/devices/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: value === "none" ? null : Number(value) }),
      })
      if (!response.ok) throw new Error("Failed to update device")
      toast.success("Device updated")
      onRefresh()
    } catch (error) {
      console.error("Error updating device:", error)
      toast.error("Error", { description: "Failed to update device" })
    }
  }

  const removeDevice = async (id: string) => {
    if (!window.confirm(`Delete device ${id}? Its stored readings will also be deleted.`)) return
    try {
      const response = await fetch(`/api/devices/${encodeURIComponent(id)}`, { method: "DELETE" })
      if (!response.ok) throw new Error("Failed to delete device")
      toast.success("Device deleted")
      onRefresh()
    } catch (error) {
      console.error("Error deleting device:", error)
      toast.error("Error", { description: "Failed to delete device" })
    }
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">IoT Devices</h2>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4" />
            Register or Update Device
          </CardTitle>
          <CardDescription>
            The ESP32-S3 sends ECG, SpO2, and pulse packets to <code>POST /api/v1/telemetry/request</code>. Unknown
            devices are added automatically. A device is online when a packet arrived in the last 10 seconds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={registerDevice} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="space-y-2">
              <Label htmlFor="device_id">Device ID *</Label>
              <Input
                id="device_id"
                placeholder="e.g. ESP32S3-BED-04"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="device_name">Device Name</Label>
              <Input
                id="device_name"
                placeholder="e.g. Ward 2 Bedside Monitor"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="device_patient">Assign to Patient</Label>
              <Select value={patientId} onValueChange={setPatientId}>
                <SelectTrigger id="device_patient">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not assigned</SelectItem>
                  {patients.map((patient) => (
                    <SelectItem key={patient.patient_id} value={String(patient.patient_id)}>
                      #{patient.patient_id} — {patient.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Device"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {devices.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Cpu className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">No devices registered yet.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {devices.map((device) => (
            <Card key={device.device_id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                  <span className="flex items-center gap-2">
                    {device.status === "online" ? (
                      <Wifi className="h-4 w-4 text-green-600" />
                    ) : (
                      <WifiOff className="h-4 w-4 text-muted-foreground" />
                    )}
                    {device.device_id}
                    {device.device_name ? <span className="text-muted-foreground">— {device.device_name}</span> : null}
                  </span>
                  <Badge variant={device.status === "online" ? "default" : "outline"}>{device.status}</Badge>
                </CardTitle>
                <CardDescription>
                  Last seen: {formatDateTime(device.last_seen)}
                  {device.patient_name ? ` · Patient: ${device.patient_name}` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Label htmlFor={`assign-${device.device_id}`} className="whitespace-nowrap">
                    Patient
                  </Label>
                  <Select
                    value={device.patient_id ? String(device.patient_id) : "none"}
                    onValueChange={(value) => assignPatient(device.device_id, value)}
                  >
                    <SelectTrigger id={`assign-${device.device_id}`} className="w-64">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not assigned</SelectItem>
                      {patients.map((patient) => (
                        <SelectItem key={patient.patient_id} value={String(patient.patient_id)}>
                          #{patient.patient_id} — {patient.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button size="sm" variant="outline" onClick={() => removeDevice(device.device_id)}>
                  <Trash2 className="h-4 w-4 mr-1" />
                  Delete
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

"use client"

import type React from "react"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Activity, AlertTriangle, CheckCircle, FileText, Heart, Pencil, Plus, X } from "lucide-react"
import { AiAnalysisCard } from "@/components/ai-analysis-card"
import type { AlertItem, ClinicalRecord, Patient, VitalReading } from "@/lib/type"
import {
  formatDateTime,
  formatEcgUnit,
  formatNumber,
  formatRecordType,
  formatRhythmClass,
  formatSpo2Status,
  formatTaskType,
  formatTimeMs,
  severityVariant,
} from "@/lib/format"

interface PatientDetailsModalProps {
  patientId: number | null
  isOpen: boolean
  onClose: () => void
  onDataChanged?: () => void
}

const EMPTY_RECORD = {
  doctor_name: "",
  record_type: "note",
}

interface RecordFieldInput {
  name: string
  custom: boolean
  value: string
}

function makeFieldRow(savedFields: string[], usedNames: string[] = []): RecordFieldInput {
  const used = new Set(usedNames.map((name) => name.toLowerCase()))
  const next = savedFields.find((field) => !used.has(field.toLowerCase()))
  if (next) return { name: next, custom: false, value: "" }
  return { name: "", custom: true, value: "" }
}

const EMPTY_PROFILE = {
  full_name: "",
  patient_code: "",
  age: "",
  gender: "none",
  phone: "",
  blood_group: "",
  address: "",
  medical_notes: "",
}

function VitalTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export function PatientDetailsModal({ patientId, isOpen, onClose, onDataChanged }: PatientDetailsModalProps) {
  const [patient, setPatient] = useState<Patient | null>(null)
  const [readings, setReadings] = useState<VitalReading[]>([])
  const [records, setRecords] = useState<ClinicalRecord[]>([])
  const [alerts, setAlerts] = useState<AlertItem[]>([])
  const [loading, setLoading] = useState(false)
  const [recordForm, setRecordForm] = useState(EMPTY_RECORD)
  const [recordFieldRows, setRecordFieldRows] = useState<RecordFieldInput[]>([makeFieldRow([])])
  const [savedFields, setSavedFields] = useState<string[]>([])
  const [savingRecord, setSavingRecord] = useState(false)
  const [editingProfile, setEditingProfile] = useState(false)
  const [profileForm, setProfileForm] = useState(EMPTY_PROFILE)
  const [savingProfile, setSavingProfile] = useState(false)

  const fetchPatient = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/patients/${patientId}`)
    if (response.ok) setPatient(await response.json())
  }, [patientId])

  const fetchReadings = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/patients/${patientId}/readings?limit=30`)
    if (response.ok) setReadings(await response.json())
  }, [patientId])

  const fetchRecords = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/patients/${patientId}/records`)
    if (response.ok) setRecords(await response.json())
  }, [patientId])

  const fetchRecordFields = useCallback(async (): Promise<string[]> => {
    try {
      const response = await fetch("/api/record-fields")
      if (!response.ok) return []
      const list: string[] = await response.json()
      setSavedFields(list)
      return list
    } catch (error) {
      console.error("Error fetching saved record fields:", error)
      return []
    }
  }, [])

  const fetchAlerts = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/alerts?patient_id=${patientId}&limit=50`)
    if (response.ok) setAlerts(await response.json())
  }, [patientId])

  useEffect(() => {
    if (!patientId || !isOpen) return
    let cancelled = false
    setLoading(true)
    setRecordForm(EMPTY_RECORD)
    setRecordFieldRows([makeFieldRow([])])
    setEditingProfile(false)
    Promise.all([fetchPatient(), fetchReadings(), fetchRecords(), fetchAlerts(), fetchRecordFields()])
      .then(([, , , , fields]) => {
        if (!cancelled) setRecordFieldRows([makeFieldRow(fields)])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [patientId, isOpen, fetchPatient, fetchReadings, fetchRecords, fetchAlerts, fetchRecordFields])

  // The ESP32-S3 sends a packet every 500 ms. Refresh readings every 2 seconds
  // and alerts every 5 seconds while the modal is open.
  useEffect(() => {
    if (!patientId || !isOpen) return
    const readingInterval = setInterval(() => {
      fetchReadings()
      fetchPatient()
    }, 2000)
    const alertInterval = setInterval(fetchAlerts, 5000)
    return () => {
      clearInterval(readingInterval)
      clearInterval(alertInterval)
    }
  }, [patientId, isOpen, fetchReadings, fetchAlerts, fetchPatient])

  const latest = readings[0] ?? null
  const waveformData = (latest?.ecg_samples ?? []).map((value, index) => ({ index, value: Number(value) }))
  const waveformUnit = latest?.ecg_unit || "mV"
  const isAdcWaveform = waveformUnit.trim().toLowerCase() === "adc"
  const activeAlerts = alerts.filter((a) => !a.acknowledged)

  const startEditProfile = () => {
    if (!patient) return
    setProfileForm({
      full_name: patient.full_name,
      patient_code: patient.patient_code ?? "",
      age: patient.age !== null ? String(patient.age) : "",
      gender: patient.gender ?? "none",
      phone: patient.phone ?? "",
      blood_group: patient.blood_group ?? "",
      address: patient.address ?? "",
      medical_notes: patient.medical_notes ?? "",
    })
    setEditingProfile(true)
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!patientId) return
    if (!profileForm.full_name.trim()) {
      toast.error("Patient name is required")
      return
    }
    setSavingProfile(true)
    try {
      const response = await fetch(`/api/patients/${patientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: profileForm.full_name,
          patient_code: profileForm.patient_code,
          age: profileForm.age === "" ? null : Number(profileForm.age),
          gender: profileForm.gender === "none" ? null : profileForm.gender,
          phone: profileForm.phone,
          blood_group: profileForm.blood_group,
          address: profileForm.address,
          medical_notes: profileForm.medical_notes,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Failed to update patient")
      toast.success("Patient updated")
      setEditingProfile(false)
      await fetchPatient()
      onDataChanged?.()
    } catch (error) {
      console.error("Error updating patient:", error)
      toast.error("Error", { description: error instanceof Error ? error.message : "Failed to update patient" })
    } finally {
      setSavingProfile(false)
    }
  }

  const updateFieldRow = (index: number, patch: Partial<RecordFieldInput>) => {
    setRecordFieldRows((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  const changeFieldRowName = (index: number, value: string) => {
    if (value === "__custom__") {
      updateFieldRow(index, { custom: true, name: "" })
    } else {
      updateFieldRow(index, { custom: false, name: value })
    }
  }

  const addFieldRow = () => {
    setRecordFieldRows((rows) => {
      const usedNames = rows.filter((row) => !row.custom && row.name.trim() !== "").map((row) => row.name)
      return [...rows, makeFieldRow(savedFields, usedNames)]
    })
  }

  const removeFieldRow = (index: number) => {
    setRecordFieldRows((rows) => (rows.length > 1 ? rows.filter((_, i) => i !== index) : rows))
  }

  const removeSavedField = async (name: string) => {
    try {
      const response = await fetch(`/api/record-fields?name=${encodeURIComponent(name)}`, { method: "DELETE" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Failed to remove field")
      toast.success(`Field "${name}" removed from saved fields`)
      setRecordFieldRows((rows) =>
        rows.map((row) => (!row.custom && row.name === name ? { ...row, custom: true } : row)),
      )
      await fetchRecordFields()
    } catch (error) {
      console.error("Error removing saved field:", error)
      toast.error("Error", { description: error instanceof Error ? error.message : "Failed to remove field" })
    }
  }

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!patientId) return

    const fields = recordFieldRows
      .map((row) => ({ name: row.name.trim(), value: row.value.trim() }))
      .filter((field) => field.name !== "" || field.value !== "")
    if (fields.length === 0) {
      toast.error("Add at least one field and value")
      return
    }
    if (fields.some((field) => !field.name)) {
      toast.error("Every field value needs a field name")
      return
    }
    if (fields.some((field) => !field.value)) {
      toast.error("Every field needs a value")
      return
    }
    const fieldKeys = fields.map((field) => field.name.toLowerCase())
    if (new Set(fieldKeys).size !== fieldKeys.length) {
      toast.error("Each field can only be used once in a record")
      return
    }

    setSavingRecord(true)
    try {
      const response = await fetch(`/api/patients/${patientId}/records`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...recordForm, fields }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Failed to add record")
      toast.success("Record added")
      setRecordForm(EMPTY_RECORD)
      const list: string[] = Array.isArray(data.record_fields) ? data.record_fields : await fetchRecordFields()
      setSavedFields(list)
      setRecordFieldRows([makeFieldRow(list)])
      fetchRecords()
      onDataChanged?.()
    } catch (error) {
      console.error("Error adding record:", error)
      toast.error("Error", { description: error instanceof Error ? error.message : "Failed to add record" })
    } finally {
      setSavingRecord(false)
    }
  }

  const acknowledgeAlert = async (alertId: number) => {
    try {
      const response = await fetch(`/api/alerts/${alertId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledged: true }),
      })
      if (!response.ok) throw new Error("Failed to acknowledge alert")
      toast.success("Alert acknowledged")
      fetchAlerts()
      onDataChanged?.()
    } catch (error) {
      console.error("Error acknowledging alert:", error)
      toast.error("Error", { description: "Failed to acknowledge alert" })
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <Heart className="h-5 w-5 text-red-500" />
            {patient ? `${patient.full_name} (Patient #${patient.patient_id})` : `Patient #${patientId}`}
            {patient?.patient_code ? <Badge variant="outline">Code {patient.patient_code}</Badge> : null}
            {activeAlerts.length > 0 && (
              <Badge variant="destructive">
                <AlertTriangle className="h-3 w-3" />
                {activeAlerts.length} active alert{activeAlerts.length === 1 ? "" : "s"}
              </Badge>
            )}
            {patient?.device_id ? <Badge variant="outline">Device {patient.device_id}</Badge> : null}
          </DialogTitle>
          <DialogDescription>
            Live ECG, SpO2, and pulse data from the ESP32-S3 monitor, clinical records, and alerts.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="live" className="w-full flex-1 overflow-hidden flex flex-col">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="live">Live Vitals</TabsTrigger>
            <TabsTrigger value="records">Clinical Records ({records.length})</TabsTrigger>
            <TabsTrigger value="alerts">Alerts ({activeAlerts.length})</TabsTrigger>
            <TabsTrigger value="profile">Patient Info</TabsTrigger>
          </TabsList>

          {/* ===== Live Vitals ===== */}
          <TabsContent value="live" className="flex-1 overflow-hidden">
            <ScrollArea className="h-[62vh] pr-3">
              <div className="mb-4">
                <AiAnalysisCard
                  patientId={patientId}
                  refreshKey={`${patient?.updated_at ?? ""}-${records[0]?.record_id ?? 0}`}
                  onAlertCreated={() => {
                    fetchAlerts()
                    onDataChanged?.()
                  }}
                />
              </div>
              {loading && !latest ? (
                <div className="flex items-center justify-center h-40">
                  <Activity className="h-8 w-8 animate-pulse text-red-500" />
                </div>
              ) : !latest ? (
                <div className="text-center py-16">
                  <Heart className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">No device readings yet.</p>
                  <p className="text-sm text-muted-foreground mt-2">
                    The ESP32-S3 sends data to POST /api/v1/telemetry/request. Link a device to this patient in the
                    Devices tab, or set the device patient ID to match PATIENT_ID in the firmware.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span>Last reading: {formatDateTime(latest.recorded_at)}</span>
                    <span>· Device: {latest.device_id}</span>
                    {latest.task_type ? <span>· Task: {formatTaskType(latest.task_type)}</span> : null}
                    {latest.request_id ? <span>· Packet: {latest.request_id}</span> : null}
                  </div>

                  {(latest.leads_off || !latest.finger_detected) && (
                    <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                      {latest.leads_off && <p>Chest electrodes are detached. Ask staff to reattach the leads.</p>}
                      {!latest.finger_detected && <p>SpO2 finger sensor does not detect a finger.</p>}
                    </div>
                  )}

                  {typeof latest.buffered_count === "number" && latest.buffered_count > 0 ? (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      The device held {latest.buffered_count} packet{latest.buffered_count === 1 ? "" : "s"} in its
                      buffer. Network to the server was down.
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    <VitalTile
                      label="Heart Rate (ECG)"
                      value={formatNumber(latest.heart_rate_bpm, 0, " bpm")}
                      hint="Edge R-peak detection"
                    />
                    <VitalTile
                      label="Fused Heart Rate"
                      value={formatNumber(latest.heart_rate_fused_bpm, 0, " bpm")}
                      hint="0.6 ECG + 0.4 pulse"
                    />
                    <VitalTile label="RR Interval" value={formatNumber(latest.rr_interval_ms, 0, " ms")} />
                    <VitalTile
                      label="SpO2"
                      value={formatNumber(latest.spo2, 1, " %")}
                      hint={formatSpo2Status(latest.spo2_status)}
                    />
                    <VitalTile label="Pulse Rate" value={formatNumber(latest.pulse_rate_bpm, 0, " bpm")} hint="MAX30102 optical" />
                    <VitalTile label="Perfusion Index" value={formatNumber(latest.perfusion_index, 2, " %")} />
                    <VitalTile label="Rhythm" value={formatRhythmClass(latest.rhythm_class)} />
                    <VitalTile
                      label="Arrhythmia"
                      value={latest.arrhythmia_detected ? "Detected" : "None"}
                      hint={latest.arrhythmia_detected ? "Open the Alerts tab" : "No arrhythmia flag"}
                    />
                    <VitalTile label="Signal Quality (SQI)" value={formatNumber(latest.signal_quality_index, 0, " %")} />
                    <VitalTile
                      label="HR / Pulse Difference"
                      value={formatNumber(latest.hr_pulse_delta_bpm, 1, " bpm")}
                    />
                    <VitalTile
                      label="Electrodes / Finger"
                      value={`${latest.leads_off ? "Leads off" : "Leads OK"} / ${latest.finger_detected ? "Finger OK" : "No finger"}`}
                    />
                  </div>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                        <span>ECG Waveform</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {waveformData.length}-point window · {formatEcgUnit(latest.ecg_unit)} ·{" "}
                          {formatNumber(latest.ecg_sample_rate_hz, 1, " Hz")}
                          {isAdcWaveform ? " · decimated from 250 Hz, baseline 2048" : ""}
                        </span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      {waveformData.length > 0 ? (
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={waveformData} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                              <CartesianGrid strokeDasharray="3 3" />
                              <XAxis dataKey="index" tick={{ fontSize: 11 }} />
                              <YAxis tick={{ fontSize: 11 }} />
                              <Tooltip
                                formatter={(value) => [
                                  isAdcWaveform
                                    ? `${Math.round(Number(value))} ADC`
                                    : `${Number(value).toFixed(3)} ${waveformUnit}`,
                                  isAdcWaveform ? "ADC value" : "Voltage",
                                ]}
                                labelFormatter={(label) => `Point ${label}`}
                              />
                              <Line
                                type="monotone"
                                dataKey="value"
                                stroke="#dc2626"
                                strokeWidth={2}
                                dot={false}
                                isAnimationActive={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">No ECG waveform stored for this reading.</p>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">Reading Log</CardTitle>
                    </CardHeader>
                    <CardContent className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="py-2 pr-4 font-medium">Time</th>
                            <th className="py-2 pr-4 font-medium">Task</th>
                            <th className="py-2 pr-4 font-medium">ECG HR</th>
                            <th className="py-2 pr-4 font-medium">Fused HR</th>
                            <th className="py-2 pr-4 font-medium">RR (ms)</th>
                            <th className="py-2 pr-4 font-medium">SpO2 (%)</th>
                            <th className="py-2 pr-4 font-medium">Pulse</th>
                            <th className="py-2 pr-4 font-medium">Rhythm</th>
                            <th className="py-2 pr-4 font-medium">SQI (%)</th>
                            <th className="py-2 font-medium">Contacts</th>
                          </tr>
                        </thead>
                        <tbody>
                          {readings.slice(0, 15).map((reading) => (
                            <tr key={reading.reading_id} className="border-b last:border-0">
                              <td className="py-2 pr-4 whitespace-nowrap">{formatTimeMs(reading.recorded_at)}</td>
                              <td className="py-2 pr-4 whitespace-nowrap text-xs">{formatTaskType(reading.task_type)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.heart_rate_bpm, 0)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.heart_rate_fused_bpm, 0)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.rr_interval_ms, 0)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.spo2, 1)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.pulse_rate_bpm, 0)}</td>
                              <td className="py-2 pr-4 whitespace-nowrap">{formatRhythmClass(reading.rhythm_class)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.signal_quality_index, 0)}</td>
                              <td className="py-2 whitespace-nowrap">
                                {reading.leads_off ? "Leads off" : "Leads OK"} ·{" "}
                                {reading.finger_detected ? "Finger OK" : "No finger"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </CardContent>
                  </Card>
                </div>
              )}
            </ScrollArea>
          </TabsContent>

          {/* ===== Clinical Records ===== */}
          <TabsContent value="records" className="flex-1 overflow-hidden">
            <ScrollArea className="h-[62vh] pr-3">
              <div className="space-y-6 py-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Plus className="h-4 w-4" />
                      Add Clinical Record
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleAddRecord} className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="doctor_name">Doctor Name</Label>
                          <Input
                            id="doctor_name"
                            value={recordForm.doctor_name}
                            onChange={(e) => setRecordForm({ ...recordForm, doctor_name: e.target.value })}
                            placeholder="Dr. Name"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="record_type">Record Type</Label>
                          <Select
                            value={recordForm.record_type}
                            onValueChange={(value) => setRecordForm({ ...recordForm, record_type: value })}
                          >
                            <SelectTrigger id="record_type">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="note">Note</SelectItem>
                              <SelectItem value="diagnosis">Diagnosis</SelectItem>
                              <SelectItem value="prescription">Prescription</SelectItem>
                              <SelectItem value="observation">Observation</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label>Record Fields</Label>
                          <Button type="button" size="sm" variant="outline" onClick={addFieldRow}>
                            <Plus className="h-4 w-4" />
                            Add Field
                          </Button>
                        </div>
                        <div className="space-y-2">
                          {recordFieldRows.map((row, index) => (
                            <div
                              key={index}
                              className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] gap-2 items-start rounded-lg border p-2"
                            >
                              <div className="space-y-1">
                                {savedFields.length > 0 ? (
                                  <Select
                                    value={row.custom ? "__custom__" : row.name}
                                    onValueChange={(value) => changeFieldRowName(index, value)}
                                  >
                                    <SelectTrigger className="w-full" aria-label="Field name">
                                      <SelectValue placeholder="Select field" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {savedFields.map((field) => (
                                        <SelectItem key={field} value={field}>
                                          {field}
                                        </SelectItem>
                                      ))}
                                      <SelectItem value="__custom__">+ Custom field...</SelectItem>
                                    </SelectContent>
                                  </Select>
                                ) : null}
                                {row.custom || savedFields.length === 0 ? (
                                  <Input
                                    value={row.name}
                                    onChange={(e) => updateFieldRow(index, { name: e.target.value })}
                                    placeholder={
                                      savedFields.length > 0 ? "New field name" : "Field name (e.g. Blood Pressure)"
                                    }
                                    aria-label="Custom field name"
                                  />
                                ) : null}
                              </div>
                              <Input
                                value={row.value}
                                onChange={(e) => updateFieldRow(index, { value: e.target.value })}
                                placeholder="Value / finding"
                                aria-label="Field value"
                              />
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => removeFieldRow(index)}
                                disabled={recordFieldRows.length === 1}
                                aria-label="Remove field row"
                                className="text-muted-foreground hover:text-destructive"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Pick a saved field or add a custom one. New field names are saved automatically so you can
                          reuse them next time.
                        </p>
                      </div>

                      <div className="flex justify-end">
                        <Button type="submit" disabled={savingRecord}>
                          {savingRecord ? "Saving..." : "Add Record"}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center justify-between gap-2 text-base">
                      <span>Saved Fields</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {savedFields.length} field{savedFields.length === 1 ? "" : "s"}
                      </span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {savedFields.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No saved fields yet. Add a custom field to a record and it will appear here for reuse.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-2">
                          {savedFields.map((field) => (
                            <span
                              key={field}
                              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
                            >
                              {field}
                              <button
                                type="button"
                                onClick={() => removeSavedField(field)}
                                aria-label={`Remove saved field ${field}`}
                                className="rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground mt-2">
                          Removing a saved field hides it from the picker. Existing records keep their values.
                        </p>
                      </>
                    )}
                  </CardContent>
                </Card>

                {records.length === 0 ? (
                  <div className="text-center py-10">
                    <FileText className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">No clinical records for this patient yet.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {records.map((record) => (
                      <Card key={record.record_id}>
                        <CardHeader className="pb-2">
                          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                            <span>{record.title || formatRecordType(record.record_type)}</span>
                            <span className="flex items-center gap-2">
                              <Badge variant="outline">{record.record_type}</Badge>
                              <span className="text-xs font-normal text-muted-foreground">
                                {formatDateTime(record.created_at)}
                              </span>
                            </span>
                          </CardTitle>
                          {record.doctor_name ? (
                            <p className="text-xs text-muted-foreground">{record.doctor_name}</p>
                          ) : null}
                        </CardHeader>
                        {record.fields.length > 0 || record.notes ? (
                          <CardContent className="space-y-3">
                            {record.fields.length > 0 ? (
                              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                                {record.fields.map((field, index) => (
                                  <div key={`${record.record_id}-${index}`}>
                                    <dt className="text-xs font-medium text-muted-foreground">{field.name}</dt>
                                    <dd className="whitespace-pre-wrap break-words">{field.value}</dd>
                                  </div>
                                ))}
                              </dl>
                            ) : null}
                            {record.notes ? <p className="text-sm whitespace-pre-wrap">{record.notes}</p> : null}
                          </CardContent>
                        ) : null}
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* ===== Alerts ===== */}
          <TabsContent value="alerts" className="flex-1 overflow-hidden">
            <ScrollArea className="h-[62vh] pr-3">
              <div className="space-y-3 py-2">
                {alerts.length === 0 ? (
                  <div className="text-center py-16">
                    <CheckCircle className="h-10 w-10 text-green-500 mx-auto mb-3" />
                    <p className="text-muted-foreground">No alerts for this patient.</p>
                  </div>
                ) : (
                  alerts.map((alert) => (
                    <Card
                      key={alert.alert_id}
                      className={!alert.acknowledged && alert.severity === "high" ? "border-red-300 bg-red-50/40" : ""}
                    >
                      <CardHeader className="pb-2">
                        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                          <span>{alert.message}</span>
                          <Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(alert.created_at)} · {alert.alert_type.replace(/_/g, " ")}
                        </p>
                      </CardHeader>
                      {!alert.acknowledged && (
                        <CardContent className="flex justify-end">
                          <Button size="sm" variant="outline" onClick={() => acknowledgeAlert(alert.alert_id)}>
                            <CheckCircle className="h-4 w-4 mr-1" />
                            Acknowledge
                          </Button>
                        </CardContent>
                      )}
                    </Card>
                  ))
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* ===== Profile ===== */}
          <TabsContent value="profile" className="flex-1 overflow-hidden">
            <ScrollArea className="h-[62vh] pr-3">
              <div className="py-2">
                {patient ? (
                  editingProfile ? (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base">Edit Patient Information</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <form onSubmit={handleSaveProfile} className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <Label htmlFor="edit_full_name">Full Name *</Label>
                              <Input
                                id="edit_full_name"
                                value={profileForm.full_name}
                                onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                                required
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="edit_patient_code">Device Patient ID</Label>
                              <Input
                                id="edit_patient_code"
                                value={profileForm.patient_code}
                                onChange={(e) => setProfileForm({ ...profileForm, patient_code: e.target.value })}
                                placeholder="e.g. PATIENT-8812"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="edit_age">Age</Label>
                              <Input
                                id="edit_age"
                                type="number"
                                min="0"
                                max="130"
                                value={profileForm.age}
                                onChange={(e) => setProfileForm({ ...profileForm, age: e.target.value })}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="edit_gender">Gender</Label>
                              <Select
                                value={profileForm.gender}
                                onValueChange={(value) => setProfileForm({ ...profileForm, gender: value })}
                              >
                                <SelectTrigger id="edit_gender">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">Not set</SelectItem>
                                  <SelectItem value="Male">Male</SelectItem>
                                  <SelectItem value="Female">Female</SelectItem>
                                  <SelectItem value="Other">Other</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="edit_phone">Phone</Label>
                              <Input
                                id="edit_phone"
                                value={profileForm.phone}
                                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="edit_blood_group">Blood Group</Label>
                              <Input
                                id="edit_blood_group"
                                value={profileForm.blood_group}
                                onChange={(e) => setProfileForm({ ...profileForm, blood_group: e.target.value })}
                                placeholder="e.g. O+"
                              />
                            </div>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="edit_address">Address</Label>
                            <Input
                              id="edit_address"
                              value={profileForm.address}
                              onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="edit_notes">Medical Notes</Label>
                            <textarea
                              id="edit_notes"
                              rows={3}
                              value={profileForm.medical_notes}
                              onChange={(e) => setProfileForm({ ...profileForm, medical_notes: e.target.value })}
                              className="w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button type="button" variant="outline" onClick={() => setEditingProfile(false)}>
                              Cancel
                            </Button>
                            <Button type="submit" disabled={savingProfile}>
                              {savingProfile ? "Saving..." : "Save Changes"}
                            </Button>
                          </div>
                        </form>
                      </CardContent>
                    </Card>
                  ) : (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center justify-between gap-2 text-base">
                          <span>Patient Information</span>
                          <Button size="sm" variant="outline" onClick={startEditProfile}>
                            <Pencil className="h-4 w-4 mr-1" />
                            Edit Details
                          </Button>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div>
                          <span className="font-medium">Full Name:</span> {patient.full_name}
                        </div>
                        <div>
                          <span className="font-medium">Patient ID:</span> #{patient.patient_id}
                        </div>
                        <div>
                          <span className="font-medium">Device Patient ID:</span> {patient.patient_code || "—"}
                        </div>
                        <div>
                          <span className="font-medium">Age:</span> {patient.age ?? "—"}
                        </div>
                        <div>
                          <span className="font-medium">Gender:</span> {patient.gender ?? "—"}
                        </div>
                        <div>
                          <span className="font-medium">Phone:</span> {patient.phone ?? "—"}
                        </div>
                        <div>
                          <span className="font-medium">Blood Group:</span> {patient.blood_group ?? "—"}
                        </div>
                        <div>
                          <span className="font-medium">Address:</span> {patient.address ?? "—"}
                        </div>
                        <div>
                          <span className="font-medium">Registered:</span> {formatDateTime(patient.created_at)}
                        </div>
                        <div>
                          <span className="font-medium">Devices:</span>{" "}
                          {patient.devices && patient.devices.length > 0
                            ? patient.devices.map((d) => `${d.device_id} (${d.status})`).join(", ")
                            : patient.device_id || "—"}
                        </div>
                        <div className="md:col-span-2">
                          <span className="font-medium">Medical Notes:</span>{" "}
                          <span className="whitespace-pre-wrap">{patient.medical_notes || "—"}</span>
                        </div>
                      </CardContent>
                    </Card>
                  )
                ) : (
                  <p className="text-sm text-muted-foreground">Loading patient information...</p>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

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
import { Activity, AlertTriangle, CheckCircle, FileText, Heart, Plus } from "lucide-react"
import type { AlertItem, ClinicalRecord, Patient, VitalReading } from "@/lib/type"
import { formatDateTime, formatNumber, formatTime, severityVariant } from "@/lib/format"

interface PatientDetailsModalProps {
  patientId: number | null
  isOpen: boolean
  onClose: () => void
  onDataChanged?: () => void
}

const EMPTY_RECORD = {
  doctor_name: "",
  record_type: "note",
  title: "",
  notes: "",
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
  const [savingRecord, setSavingRecord] = useState(false)

  const fetchPatient = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/patients/${patientId}`)
    if (response.ok) setPatient(await response.json())
  }, [patientId])

  const fetchReadings = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/patients/${patientId}/readings?limit=20`)
    if (response.ok) setReadings(await response.json())
  }, [patientId])

  const fetchRecords = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/patients/${patientId}/records`)
    if (response.ok) setRecords(await response.json())
  }, [patientId])

  const fetchAlerts = useCallback(async () => {
    if (!patientId) return
    const response = await fetch(`/api/alerts?patient_id=${patientId}&limit=50`)
    if (response.ok) setAlerts(await response.json())
  }, [patientId])

  useEffect(() => {
    if (!patientId || !isOpen) return
    setLoading(true)
    setRecordForm(EMPTY_RECORD)
    Promise.all([fetchPatient(), fetchReadings(), fetchRecords(), fetchAlerts()]).finally(() => setLoading(false))
  }, [patientId, isOpen, fetchPatient, fetchReadings, fetchRecords, fetchAlerts])

  // Live refresh of readings and alerts while the modal is open.
  useEffect(() => {
    if (!patientId || !isOpen) return
    const interval = setInterval(() => {
      fetchReadings()
      fetchAlerts()
    }, 5000)
    return () => clearInterval(interval)
  }, [patientId, isOpen, fetchReadings, fetchAlerts])

  const latest = readings[0] ?? null
  const waveformData = (latest?.ecg_samples ?? []).map((mv, index) => ({ index, mv: Number(mv) }))
  const activeAlerts = alerts.filter((a) => !a.acknowledged)

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!patientId) return
    if (!recordForm.title.trim()) {
      toast.error("Record title is required")
      return
    }

    setSavingRecord(true)
    try {
      const response = await fetch(`/api/patients/${patientId}/records`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recordForm),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Failed to add record")
      toast.success("Record added")
      setRecordForm(EMPTY_RECORD)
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
            {activeAlerts.length > 0 && (
              <Badge variant="destructive">
                <AlertTriangle className="h-3 w-3" />
                {activeAlerts.length} active alert{activeAlerts.length === 1 ? "" : "s"}
              </Badge>
            )}
            {patient?.device_id ? <Badge variant="outline">Device {patient.device_id}</Badge> : null}
          </DialogTitle>
          <DialogDescription>Live ECG and vital signs from the IoT device, clinical records, and alerts.</DialogDescription>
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
              {loading && !latest ? (
                <div className="flex items-center justify-center h-40">
                  <Activity className="h-8 w-8 animate-pulse text-red-500" />
                </div>
              ) : !latest ? (
                <div className="text-center py-16">
                  <Heart className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">No device readings yet.</p>
                  <p className="text-sm text-muted-foreground mt-2">
                    Link an IoT device to this patient in the Devices tab, then send data to POST /api/ingest.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span>Last reading: {formatDateTime(latest.recorded_at)}</span>
                    <span>· Device: {latest.device_id}</span>
                  </div>

                  {(latest.leads_off || !latest.finger_detected) && (
                    <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                      {latest.leads_off && <p>Chest electrodes are detached. Ask staff to reattach the leads.</p>}
                      {!latest.finger_detected && <p>SpO2 finger sensor does not detect a finger.</p>}
                    </div>
                  )}

                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    <VitalTile label="Heart Rate" value={formatNumber(latest.heart_rate_bpm, 0, " bpm")} hint="Edge R-peak (Pan-Tompkins)" />
                    <VitalTile label="RR Interval" value={formatNumber(latest.rr_interval_ms, 0, " ms")} />
                    <VitalTile label="SpO2" value={formatNumber(latest.spo2, 1, " %")} />
                    <VitalTile label="Pulse Rate" value={formatNumber(latest.pulse_rate_bpm, 0, " bpm")} hint="Optical sensor" />
                    <VitalTile label="Perfusion Index" value={formatNumber(latest.perfusion_index, 2, " %")} />
                    <VitalTile label="Rhythm" value={latest.rhythm_class || "—"} />
                    <VitalTile label="Signal Quality (SQI)" value={formatNumber(latest.signal_quality_index, 0, " %")} />
                    <VitalTile
                      label="Electrodes / Finger"
                      value={`${latest.leads_off ? "Leads off" : "Leads attached"} / ${latest.finger_detected ? "Finger OK" : "No finger"}`}
                    />
                  </div>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center justify-between text-base">
                        <span>ECG Waveform</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {waveformData.length}-point window · {latest.ecg_unit || "mV"} · sampled at {latest.ecg_sample_rate_hz || 250} Hz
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
                                formatter={(value) => [`${Number(value).toFixed(3)} ${latest.ecg_unit || "mV"}`, "Voltage"]}
                                labelFormatter={(label) => `Point ${label}`}
                              />
                              <Line type="monotone" dataKey="mv" stroke="#dc2626" strokeWidth={2} dot={false} isAnimationActive={false} />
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
                      <CardTitle className="text-base">Recent Readings</CardTitle>
                    </CardHeader>
                    <CardContent className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="py-2 pr-4 font-medium">Time</th>
                            <th className="py-2 pr-4 font-medium">HR (bpm)</th>
                            <th className="py-2 pr-4 font-medium">RR (ms)</th>
                            <th className="py-2 pr-4 font-medium">SpO2 (%)</th>
                            <th className="py-2 pr-4 font-medium">Rhythm</th>
                            <th className="py-2 pr-4 font-medium">SQI (%)</th>
                            <th className="py-2 font-medium">Leads</th>
                          </tr>
                        </thead>
                        <tbody>
                          {readings.slice(0, 10).map((reading) => (
                            <tr key={reading.reading_id} className="border-b last:border-0">
                              <td className="py-2 pr-4 whitespace-nowrap">{formatTime(reading.recorded_at)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.heart_rate_bpm, 0)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.rr_interval_ms, 0)}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.spo2, 1)}</td>
                              <td className="py-2 pr-4">{reading.rhythm_class || "—"}</td>
                              <td className="py-2 pr-4">{formatNumber(reading.signal_quality_index, 0)}</td>
                              <td className="py-2">{reading.leads_off ? "Off" : "Attached"}</td>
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
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                        <div className="space-y-2">
                          <Label htmlFor="record_title">Title *</Label>
                          <Input
                            id="record_title"
                            value={recordForm.title}
                            onChange={(e) => setRecordForm({ ...recordForm, title: e.target.value })}
                            placeholder="Short title"
                            required
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="record_notes">Notes</Label>
                        <textarea
                          id="record_notes"
                          rows={3}
                          value={recordForm.notes}
                          onChange={(e) => setRecordForm({ ...recordForm, notes: e.target.value })}
                          placeholder="Clinical notes, complaints, treatment plan..."
                          className="w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
                        />
                      </div>
                      <div className="flex justify-end">
                        <Button type="submit" disabled={savingRecord}>
                          {savingRecord ? "Saving..." : "Add Record"}
                        </Button>
                      </div>
                    </form>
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
                            <span>{record.title}</span>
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
                        {record.notes ? (
                          <CardContent>
                            <p className="text-sm whitespace-pre-wrap">{record.notes}</p>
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
                    <Card key={alert.alert_id} className={!alert.acknowledged && alert.severity === "high" ? "border-red-300 bg-red-50/40" : ""}>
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
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">Patient Information</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="font-medium">Full Name:</span> {patient.full_name}
                      </div>
                      <div>
                        <span className="font-medium">Patient ID:</span> #{patient.patient_id}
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
                      <div className="md:col-span-2">
                        <span className="font-medium">Medical Notes:</span>{" "}
                        <span className="whitespace-pre-wrap">{patient.medical_notes || "—"}</span>
                      </div>
                    </CardContent>
                  </Card>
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

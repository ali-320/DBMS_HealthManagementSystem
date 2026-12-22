"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Activity, ArrowLeft, Cpu, FileText, Heart, User, Wifi, WifiOff } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { AiAnalysisCard } from "@/components/ai-analysis-card"
import type { ClinicalRecord, MonitoringDevice, Patient, VitalReading } from "@/lib/type"
import {
  formatDateTime,
  formatEcgUnit,
  formatNumber,
  formatRecordType,
  formatRhythmClass,
  formatSpo2Status,
  formatTaskType,
} from "@/lib/format"

function VitalTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export default function DeviceMonitoringPage() {
  const params = useParams()
  const rawParam = params?.deviceId
  const rawId = Array.isArray(rawParam) ? rawParam[0] : rawParam ?? ""
  const deviceId = (() => {
    try {
      return decodeURIComponent(rawId)
    } catch {
      return rawId
    }
  })()

  const [device, setDevice] = useState<MonitoringDevice | null>(null)
  const [patient, setPatient] = useState<Patient | null>(null)
  const [readings, setReadings] = useState<VitalReading[]>([])
  const [records, setRecords] = useState<ClinicalRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const fetchDevice = useCallback(async () => {
    if (!deviceId) {
      setNotFound(true)
      return
    }
    try {
      const response = await fetch(`/api/monitoring/${encodeURIComponent(deviceId)}`)
      if (response.status === 404) {
        setDevice(null)
        setNotFound(true)
        return
      }
      if (!response.ok) return
      setNotFound(false)
      setDevice(await response.json())
    } catch (error) {
      console.error("Error fetching monitoring device:", error)
    }
  }, [deviceId])

  // Live vitals and device status refresh every 2 seconds, like the patient modal.
  useEffect(() => {
    setLoading(true)
    fetchDevice().finally(() => setLoading(false))
    const interval = setInterval(fetchDevice, 2000)
    return () => clearInterval(interval)
  }, [fetchDevice])

  const patientId = device?.patient_id ?? null

  // Patient details and clinical records load when the linked patient changes.
  useEffect(() => {
    if (patientId === null) {
      setPatient(null)
      setRecords([])
      return
    }
    let cancelled = false
    const load = async () => {
      try {
        const [patientRes, recordsRes] = await Promise.all([
          fetch(`/api/patients/${patientId}`),
          fetch(`/api/patients/${patientId}/records`),
        ])
        if (cancelled) return
        if (patientRes.ok) setPatient(await patientRes.json())
        if (recordsRes.ok) setRecords(await recordsRes.json())
      } catch (error) {
        console.error("Error fetching patient details:", error)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [patientId])

  // Reading history: newest 100 readings for the patient, refreshed every 5 seconds.
  useEffect(() => {
    if (patientId === null) {
      setReadings([])
      return
    }
    let cancelled = false
    const load = async () => {
      try {
        const response = await fetch(`/api/patients/${patientId}/readings?limit=100`)
        if (!cancelled && response.ok) setReadings(await response.json())
      } catch (error) {
        console.error("Error fetching reading history:", error)
      }
    }
    load()
    const interval = setInterval(load, 5000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [patientId])

  const latest = device?.latest_reading ?? readings[0] ?? null
  const waveformData = (latest?.ecg_samples ?? []).map((value, index) => ({ index, value: Number(value) }))
  const waveformUnit = latest?.ecg_unit || "mV"
  const isAdcWaveform = waveformUnit.trim().toLowerCase() === "adc"

  if (loading && !device) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Heart className="h-8 w-8 animate-pulse text-red-500 mx-auto mb-4" />
          <p className="text-gray-600">Loading device monitoring...</p>
        </div>
      </div>
    )
  }

  if (notFound || !device) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-3xl mx-auto">
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <Cpu className="h-12 w-12 text-muted-foreground mb-4" />
              <h1 className="text-xl font-semibold mb-2">Device not found</h1>
              <p className="text-muted-foreground mb-4">
                No monitoring card exists for device &quot;{deviceId || "unknown"}&quot;.
              </p>
              <Button asChild>
                <Link href="/?tab=monitoring">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Monitoring
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <Link
          href="/?tab=monitoring"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground w-fit"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Monitoring
        </Link>

        {/* Device + patient header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex flex-wrap items-center gap-2">
              <Cpu className="h-6 w-6 text-muted-foreground" />
              {device.device_name || device.device_id}
              <Badge variant={device.status === "online" ? "default" : "outline"}>
                {device.status === "online" ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {device.status}
              </Badge>
            </h1>
            <p className="text-gray-600 mt-1">
              Device ID: {device.device_id}
              {device.last_seen ? ` · Last seen ${formatDateTime(device.last_seen)}` : " · No packets yet"}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-sm text-muted-foreground">Patient</p>
            <p className="text-lg font-semibold flex items-center sm:justify-end gap-2">
              <User className="h-4 w-4" />
              {patient?.full_name ?? device.patient_name ?? "No patient assigned"}
            </p>
            {patient?.patient_code ? (
              <p className="text-sm text-muted-foreground">Code {patient.patient_code}</p>
            ) : null}
          </div>
        </div>

        {/* Patient details */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4" />
              Patient Details
            </CardTitle>
          </CardHeader>
          <CardContent>
            {patient ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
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
                    : device.device_id}
                </div>
                <div className="md:col-span-2 lg:col-span-3">
                  <span className="font-medium">Medical Notes:</span>{" "}
                  <span className="whitespace-pre-wrap">{patient.medical_notes || "—"}</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {device.patient_id === null
                  ? "This device is not linked to a patient. Assign it to a patient in the Devices tab to see patient details and clinical records."
                  : "Loading patient details..."}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Live vitals */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span className="flex items-center gap-2">
                <Heart className="h-4 w-4 text-red-500" />
                Live Vitals
              </span>
              {latest ? (
                <span className="text-xs font-normal text-muted-foreground">
                  Last reading: {formatDateTime(latest.recorded_at)} · Task: {formatTaskType(latest.task_type)}
                  {latest.request_id ? ` · Packet: ${latest.request_id}` : ""}
                </span>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!latest ? (
              <div className="text-center py-10">
                <Heart className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                <p className="text-muted-foreground">No readings yet for this device.</p>
              </div>
            ) : (
              <div className="space-y-4">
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
                  <VitalTile
                    label="Pulse Rate"
                    value={formatNumber(latest.pulse_rate_bpm, 0, " bpm")}
                    hint="MAX30102 optical"
                  />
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

                <div className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <p className="text-sm font-medium">ECG Waveform</p>
                    <span className="text-xs text-muted-foreground">
                      {waveformData.length}-point window · {formatEcgUnit(latest.ecg_unit)} ·{" "}
                      {formatNumber(latest.ecg_sample_rate_hz, 1, " Hz")}
                      {isAdcWaveform ? " · decimated from 250 Hz, baseline 2048" : ""}
                    </span>
                  </div>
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
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* AI anomaly check */}
        <AiAnalysisCard
          patientId={patientId}
          refreshKey={`${patient?.updated_at ?? ""}-${records[0]?.record_id ?? 0}`}
        />

        {/* Reading history */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span className="flex items-center gap-2">
                <Activity className="h-4 w-4" />
                Reading History
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {patientId === null ? "" : `${readings.length} readings shown (newest first)`}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {patientId === null ? (
              <p className="text-sm text-muted-foreground">
                No patient is linked to this device, so there is no patient history.
              </p>
            ) : readings.length === 0 ? (
              <p className="text-sm text-muted-foreground">No readings recorded yet.</p>
            ) : (
              <div className="max-h-[28rem] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Time</th>
                      <th className="py-2 pr-4 font-medium">Device</th>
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
                    {readings.map((reading) => (
                      <tr key={reading.reading_id} className="border-b last:border-0">
                        <td className="py-2 pr-4 whitespace-nowrap">{formatDateTime(reading.recorded_at)}</td>
                        <td className="py-2 pr-4 whitespace-nowrap">{reading.device_id}</td>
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
              </div>
            )}
          </CardContent>
        </Card>

        {/* Clinical records */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span className="flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Clinical Records
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {patientId === null ? "" : `${records.length} record${records.length === 1 ? "" : "s"}`}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {patientId === null ? (
              <p className="text-sm text-muted-foreground">
                No patient is linked to this device, so there are no clinical records.
              </p>
            ) : records.length === 0 ? (
              <p className="text-sm text-muted-foreground">No clinical records for this patient yet.</p>
            ) : (
              <div className="space-y-3">
                {records.map((record) => (
                  <div key={record.record_id} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{record.title || formatRecordType(record.record_type)}</p>
                      <span className="flex items-center gap-2">
                        <Badge variant="outline">{record.record_type}</Badge>
                        <span className="text-xs text-muted-foreground">{formatDateTime(record.created_at)}</span>
                      </span>
                    </div>
                    {record.doctor_name ? (
                      <p className="text-xs text-muted-foreground mt-0.5">{record.doctor_name}</p>
                    ) : null}
                    {record.fields.length > 0 ? (
                      <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                        {record.fields.map((field, index) => (
                          <div key={`${record.record_id}-${index}`}>
                            <dt className="text-xs font-medium text-muted-foreground">{field.name}</dt>
                            <dd className="whitespace-pre-wrap break-words">{field.value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    {record.notes ? <p className="text-sm whitespace-pre-wrap mt-2">{record.notes}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

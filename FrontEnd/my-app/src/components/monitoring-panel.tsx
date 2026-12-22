"use client"

import Link from "next/link"
import { Activity, ChevronRight, Cpu, User, Wifi } from "lucide-react"
import { Line, LineChart, ResponsiveContainer } from "recharts"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { MonitoringDevice } from "@/lib/type"
import { formatDateTime, formatNumber, formatRhythmClass, formatSpo2Status } from "@/lib/format"

function VitalBox({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-md border bg-muted/30 p-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold leading-tight">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function EcgSparkline({ samples }: { samples: number[] | null | undefined }) {
  const data = (samples ?? []).map((value, index) => ({ index, value: Number(value) }))
  if (data.length === 0) return null
  return (
    <div className="h-16 w-full rounded-md border bg-white p-1">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <Line
            type="monotone"
            dataKey="value"
            stroke="#dc2626"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function MonitoringPanel({ devices }: { devices: MonitoringDevice[] }) {
  const onlineCount = devices.filter((device) => device.status === "online").length

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-semibold">Device Monitoring</h2>
          <p className="text-sm text-muted-foreground">
            Live ECG and SpO2 from all ESP32 devices. Click a device card to open its vitals, patient details, and
            history.
          </p>
        </div>
        <Badge variant={onlineCount > 0 ? "default" : "outline"}>
          <Wifi className="h-3 w-3" />
          {onlineCount} / {devices.length} online
        </Badge>
      </div>

      {devices.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Cpu className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground text-center">
              No ESP32 devices yet. Register a device in the Devices tab, or let the ESP32 send its first packet.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {devices.map((device) => {
            const latest = device.latest_reading
            const leadsOff = latest?.leads_off ?? false
            const noFinger = latest ? !latest.finger_detected : false

            return (
              <Link
                key={device.device_id}
                href={`/monitoring/${encodeURIComponent(device.device_id)}`}
                className="block h-full rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full cursor-pointer transition-shadow hover:shadow-md">
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-start justify-between gap-2 text-base">
                      <span className="flex flex-wrap items-center gap-2">
                        <Cpu className="h-4 w-4 text-muted-foreground" />
                        {device.device_name || device.device_id}
                        <Badge variant={device.status === "online" ? "default" : "outline"}>{device.status}</Badge>
                      </span>
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    </CardTitle>
                    <CardDescription>
                      <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                        <User className="h-3.5 w-3.5" />
                        {device.patient_name ?? "No patient assigned"}
                        {device.patient_code ? (
                          <span className="font-normal text-muted-foreground">· {device.patient_code}</span>
                        ) : null}
                      </span>
                      <span className="mt-1 block text-xs">
                        Device ID: {device.device_id}
                        {device.patient_id !== null ? ` · Patient #${device.patient_id}` : ""}
                      </span>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {latest ? (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <VitalBox
                            label="Heart Rate (ECG)"
                            value={leadsOff ? "Leads off" : formatNumber(latest.heart_rate_bpm, 0, " bpm")}
                          />
                          <VitalBox
                            label="Fused Heart Rate"
                            value={formatNumber(latest.heart_rate_fused_bpm, 0, " bpm")}
                          />
                          <VitalBox
                            label="SpO2"
                            value={noFinger ? "No finger" : formatNumber(latest.spo2, 1, " %")}
                            hint={formatSpo2Status(latest.spo2_status)}
                          />
                          <VitalBox
                            label="Pulse Rate"
                            value={noFinger ? "—" : formatNumber(latest.pulse_rate_bpm, 0, " bpm")}
                          />
                        </div>
                        <EcgSparkline samples={latest.ecg_samples} />
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <Badge variant="outline" className="font-normal">
                            {formatRhythmClass(latest.rhythm_class)}
                          </Badge>
                          <span>SQI {formatNumber(latest.signal_quality_index, 0, " %")}</span>
                          <span>·</span>
                          <span>{formatDateTime(latest.recorded_at)}</span>
                        </div>
                        {leadsOff || noFinger ? (
                          <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                            {leadsOff ? "Chest electrodes are detached." : ""}
                            {leadsOff && noFinger ? " " : ""}
                            {noFinger ? "No finger on the SpO2 sensor." : ""}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <div className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
                        <Activity className="h-5 w-5 mx-auto mb-2 opacity-60" />
                        No readings yet. Waiting for the ESP32 to send data.
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}

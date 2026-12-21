"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CheckCircle, AlertTriangle, Clock } from "lucide-react"
import type { AlertItem } from "@/lib/type"
import { formatDateTime, severityVariant } from "@/lib/format"

interface AlertsPanelProps {
  alerts: AlertItem[]
  onRefresh: () => void
}

export function AlertsPanel({ alerts, onRefresh }: AlertsPanelProps) {
  const [statusFilter, setStatusFilter] = useState("active")
  const [severityFilter, setSeverityFilter] = useState("all")

  const filtered = alerts.filter((alert) => {
    if (statusFilter === "active" && alert.acknowledged) return false
    if (statusFilter === "acknowledged" && !alert.acknowledged) return false
    if (severityFilter !== "all" && alert.severity !== severityFilter) return false
    return true
  })

  const acknowledge = async (alertId: number) => {
    try {
      const response = await fetch(`/api/alerts/${alertId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledged: true }),
      })
      if (!response.ok) throw new Error("Failed to acknowledge alert")
      toast.success("Alert acknowledged")
      onRefresh()
    } catch (error) {
      console.error("Error acknowledging alert:", error)
      toast.error("Error", { description: "Failed to acknowledge alert" })
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-xl font-semibold">Alerts</h2>
        <div className="flex gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active only</SelectItem>
              <SelectItem value="all">All alerts</SelectItem>
              <SelectItem value="acknowledged">Acknowledged</SelectItem>
            </SelectContent>
          </Select>
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All severity</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <CheckCircle className="h-12 w-12 text-green-500 mb-4" />
            <p className="text-muted-foreground">
              {statusFilter === "active" ? "No active alerts. All monitored patients are stable." : "No alerts match these filters."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((alert) => (
            <Card
              key={alert.alert_id}
              className={!alert.acknowledged && alert.severity === "high" ? "border-red-300 bg-red-50/40" : ""}
            >
              <CardHeader className="pb-2">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                  <span className="flex items-center gap-2">
                    {alert.severity === "high" ? (
                      <AlertTriangle className="h-4 w-4 text-red-600" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-500" />
                    )}
                    Patient #{alert.patient_id}
                    {alert.patient_name ? ` — ${alert.patient_name}` : ""}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
                    <Badge variant="outline">{alert.alert_type.replace(/_/g, " ")}</Badge>
                  </span>
                </CardTitle>
                <CardDescription>{formatDateTime(alert.created_at)}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm">{alert.message}</p>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Alert #{alert.alert_id}</span>
                  {alert.acknowledged ? (
                    <Badge variant="secondary">
                      <CheckCircle className="h-3 w-3" /> Acknowledged
                    </Badge>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => acknowledge(alert.alert_id)}>
                      <CheckCircle className="h-4 w-4 mr-1" />
                      Acknowledge
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

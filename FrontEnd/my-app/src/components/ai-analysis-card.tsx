"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { AlertTriangle, BrainCircuit, CheckCircle2, Flag, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AiAnalysisAlertResponse, AiAnalysisResult } from "@/lib/type"
import { formatDateTime, formatNumber } from "@/lib/format"

interface AiAnalysisCardProps {
  patientId: number | null
  // Changes when the patient profile or clinical records change, so the card reruns.
  refreshKey?: string | number
  onAlertCreated?: () => void
}

export function AiAnalysisCard({ patientId, refreshKey, onAlertCreated }: AiAnalysisCardProps) {
  const [analysis, setAnalysis] = useState<AiAnalysisResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [flagging, setFlagging] = useState(false)
  const [activeAlertId, setActiveAlertId] = useState<number | null>(null)

  const fetchAnalysis = useCallback(
    async (refreshToken?: string | number) => {
      if (!patientId) {
        setAnalysis(null)
        setError(null)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const query =
          refreshToken === undefined ? "" : `?refresh=${encodeURIComponent(String(refreshToken))}`
        const response = await fetch(`/api/patients/${patientId}/analysis${query}`)
        const data = (await response.json()) as AiAnalysisResult & { error?: string }
        if (!response.ok) throw new Error(data.error || "AI analysis failed")
        setAnalysis(data)
      } catch (err) {
        console.error("Error loading AI analysis:", err)
        setError(err instanceof Error ? err.message : "AI analysis failed")
      } finally {
        setLoading(false)
      }
    },
    [patientId],
  )

  useEffect(() => {
    setActiveAlertId(null)
    void fetchAnalysis(refreshKey)
  }, [fetchAnalysis, refreshKey])

  const createAlert = async () => {
    if (!patientId) return
    setFlagging(true)
    try {
      const response = await fetch(`/api/patients/${patientId}/analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ create_alert: true }),
      })
      const data = (await response.json()) as AiAnalysisAlertResponse & { error?: string }
      if (!response.ok) throw new Error(data.error || "Could not create alert")
      setAnalysis(data.analysis)
      if (data.alert_id) setActiveAlertId(data.alert_id)
      if (data.alert_created) {
        toast.success("AI flag added to Alerts", { description: data.message })
        onAlertCreated?.()
      } else {
        toast.info(data.message || "No new alert was created")
      }
    } catch (err) {
      console.error("Error flagging AI analysis:", err)
      toast.error("Error", { description: err instanceof Error ? err.message : "Could not create alert" })
    } finally {
      setFlagging(false)
    }
  }

  const statusBadge = analysis ? (
    analysis.status === "flagged" ? (
      <Badge variant="destructive">
        <AlertTriangle className="h-3 w-3" />
        AI flagged
      </Badge>
    ) : analysis.status === "normal" ? (
      <Badge variant="secondary">
        <CheckCircle2 className="h-3 w-3" />
        No flag
      </Badge>
    ) : (
      <Badge variant="outline">Limited data</Badge>
    )
  ) : null

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-purple-600" />
            AI Anomaly Check
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {statusBadge}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void fetchAnalysis(refreshKey)}
              disabled={loading || !patientId}
            >
              <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              Re-run check
            </Button>
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!patientId ? (
          <p className="text-sm text-muted-foreground">
            Link a patient to this device to run the AI anomaly check.
          </p>
        ) : loading && !analysis ? (
          <p className="text-sm text-muted-foreground">Running local AI models...</p>
        ) : error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-medium">AI analysis failed.</p>
            <p className="mt-0.5">{error}</p>
          </div>
        ) : analysis ? (
          <>
            {analysis.status === "flagged" ? (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <p className="font-medium">
                  Flagged by {analysis.flagged_by.join(" and ")}.
                </p>
                <p className="mt-0.5">
                  These readings have unusual values compared with the training data. Review the fields
                  used below.
                </p>
              </div>
            ) : analysis.status === "limited" ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Limited data.</p>
                <p className="mt-0.5">
                  Only patient profile data is available. Add a clinical record with fields such as BP,
                  urea, creatinine, or hemoglobin so the models can analyze more fields.
                </p>
              </div>
            ) : (
              <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                <p className="font-medium">No AI flag with the current data.</p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(["isolation_forest", "autoencoder"] as const).map((key) => {
                const result = analysis.models[key]
                return (
                  <div key={key} className="rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{result.label}</p>
                      <Badge variant={result.flagged ? "destructive" : "secondary"}>
                        {result.flagged ? "Flagged" : "No flag"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm">
                      {key === "isolation_forest" ? "Anomaly score" : "Reconstruction error"}:{" "}
                      <span className="font-semibold">{formatNumber(result.score, 3)}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Flag when above {formatNumber(result.threshold, 3)}
                    </p>
                  </div>
                )
              })}
            </div>

            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Fields used ({analysis.provided_count} of {analysis.total_features})
              </p>
              {analysis.features_used.length === 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">No fields available yet.</p>
              ) : (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {analysis.features_used.map((field) => (
                    <span
                      key={field.name}
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs"
                    >
                      <span className="font-medium">
                        {field.label}: {field.display_value}
                      </span>
                      <span className="text-muted-foreground">({field.source_label})</span>
                    </span>
                  ))}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {analysis.missing_count} missing field{analysis.missing_count === 1 ? "" : "s"} filled with
                training medians.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Checked {formatDateTime(analysis.generated_at)}
                {activeAlertId ? ` · Alert #${activeAlertId} active` : ""}
              </p>
              {analysis.flagged ? (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => void createAlert()}
                  disabled={flagging}
                >
                  <Flag className="h-3.5 w-3.5" />
                  {flagging ? "Adding..." : "Flag in Alerts"}
                </Button>
              ) : null}
            </div>

            <p className="text-xs text-muted-foreground">{analysis.note}</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No analysis result yet.</p>
        )}
      </CardContent>
    </Card>
  )
}

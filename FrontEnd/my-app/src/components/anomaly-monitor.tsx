"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Search,
  TrendingUp,
  Brain,
  Zap,
  TreePine,
  Eye,
  BarChart3,
} from "lucide-react"
import { toast } from "sonner"

interface Anomaly {
  alert_id: number
  patient_id: number
  model_id: number
  model_name: string
  model_type: string
  anomaly_score: number | string // Allow string type from database
  threshold: number | string // Allow string type from database
  severity: string
  status: string
  detected_at: string
  metadata?: any
}

interface AnomalyStats {
  total: number
  new: number
  acknowledged: number
  resolved: number
  high_severity: number
  medium_severity: number
  low_severity: number
  by_model: { [key: string]: number }
}

export function AnomalyMonitor() {
  const [anomalies, setAnomalies] = useState<Anomaly[]>([])
  const [filteredAnomalies, setFilteredAnomalies] = useState<Anomaly[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [severityFilter, setSeverityFilter] = useState("all")
  const [modelFilter, setModelFilter] = useState("all")
  const [selectedAnomaly, setSelectedAnomaly] = useState<Anomaly | null>(null)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [stats, setStats] = useState<AnomalyStats | null>(null)

  useEffect(() => {
    fetchAnomalies()
    const interval = setInterval(fetchAnomalies, 30000) // Refresh every 30 seconds
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    applyFilters()
  }, [anomalies, searchTerm, statusFilter, severityFilter, modelFilter])

  const fetchAnomalies = async () => {
    try {
      const response = await fetch("/api/anomalies?limit=100")
      const data = await response.json()
      setAnomalies(data)
      calculateStats(data)
      setLoading(false)
    } catch (error) {
      console.error("Error fetching anomalies:", error)
      setLoading(false)
    }
  }

  const calculateStats = (data: Anomaly[]) => {
    const stats: AnomalyStats = {
      total: data.length,
      new: data.filter((a) => a.status === "new").length,
      acknowledged: data.filter((a) => a.status === "acknowledged").length,
      resolved: data.filter((a) => a.status === "resolved").length,
      high_severity: data.filter((a) => a.severity === "high").length,
      medium_severity: data.filter((a) => a.severity === "medium").length,
      low_severity: data.filter((a) => a.severity === "low").length,
      by_model: {},
    }

    data.forEach((anomaly) => {
      stats.by_model[anomaly.model_name] = (stats.by_model[anomaly.model_name] || 0) + 1
    })

    setStats(stats)
  }

  const applyFilters = () => {
    let filtered = anomalies

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(
        (anomaly) =>
          anomaly.patient_id.toString().includes(searchTerm) ||
          anomaly.model_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          anomaly.severity.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    }

    // Status filter
    if (statusFilter !== "all") {
      filtered = filtered.filter((anomaly) => anomaly.status === statusFilter)
    }

    // Severity filter
    if (severityFilter !== "all") {
      filtered = filtered.filter((anomaly) => anomaly.severity === severityFilter)
    }

    // Model filter
    if (modelFilter !== "all") {
      filtered = filtered.filter((anomaly) => anomaly.model_name === modelFilter)
    }

    setFilteredAnomalies(filtered)
  }

  const updateAnomalyStatus = async (alertId: number, newStatus: string) => {
    try {
      const response = await fetch(`/api/anomalies/${alertId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      })

      if (response.ok) {
        toast.success("Status Updated", {
          description: `Anomaly marked as ${newStatus}`,
        })
        fetchAnomalies() // Refresh the list
      } else {
        throw new Error("Failed to update status")
      }
    } catch (error) {
      console.error("Error updating anomaly status:", error)
      toast.error("Error", {
        description: "Failed to update anomaly status",
      })
    }
  }

  const openAnomalyDetails = (anomaly: Anomaly) => {
    setSelectedAnomaly(anomaly)
    setIsDetailModalOpen(true)
  }

  const getModelIcon = (modelName: string) => {
    if (modelName.includes("Isolation")) return <TreePine className="h-4 w-4" />
    if (modelName.includes("Autoencoder")) return <Brain className="h-4 w-4" />
    if (modelName.includes("XGBoost")) return <Zap className="h-4 w-4" />
    return <BarChart3 className="h-4 w-4" />
  }

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "high":
        return "destructive"
      case "medium":
        return "default"
      case "low":
        return "secondary"
      default:
        return "outline"
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "new":
        return <AlertTriangle className="h-4 w-4 text-red-500" />
      case "acknowledged":
        return <Clock className="h-4 w-4 text-yellow-500" />
      case "resolved":
        return <CheckCircle className="h-4 w-4 text-green-500" />
      default:
        return <AlertTriangle className="h-4 w-4" />
    }
  }

  const getModelDescription = (modelName: string) => {
    if (modelName.includes("Isolation")) {
      return "Detects anomalies by isolating observations in feature space. Effective for identifying outliers in patient vitals."
    }
    if (modelName.includes("Autoencoder")) {
      return "Neural network that learns normal patterns and flags deviations. Excellent for complex, multi-dimensional anomalies."
    }
    if (modelName.includes("XGBoost")) {
      return "Gradient boosting model trained on historical data. Provides high accuracy for structured medical data."
    }
    return "AI model for anomaly detection in medical data."
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <AlertTriangle className="h-8 w-8 animate-pulse text-orange-500 mx-auto mb-4" />
          <p className="text-muted-foreground">Loading anomaly data...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-xl font-semibold">AI Anomaly Detection Monitor</h2>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs">
            Auto-refresh: 30s
          </Badge>
        </div>
      </div>

      {/* Statistics Cards */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Anomalies</CardTitle>
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.total}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">New Alerts</CardTitle>
              <AlertTriangle className="h-4 w-4 text-red-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">{stats.new}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">High Severity</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-orange-600">{stats.high_severity}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Resolved</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">{stats.resolved}</div>
            </CardContent>
          </Card>
        </div>
      )}

      <Tabs defaultValue="alerts" className="space-y-4">
        <TabsList>
          <TabsTrigger value="alerts">Active Alerts</TabsTrigger>
          <TabsTrigger value="models">Model Performance</TabsTrigger>
        </TabsList>

        <TabsContent value="alerts" className="space-y-4">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
              <Input
                placeholder="Search anomalies..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="acknowledged">Acknowledged</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
              </SelectContent>
            </Select>

            <Select value={severityFilter} onValueChange={setSeverityFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Severity" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Severity</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>

            <Select value={modelFilter} onValueChange={setModelFilter}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Model" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Models</SelectItem>
                <SelectItem value="Isolation_forest">Isolation Forest</SelectItem>
                <SelectItem value="Dense Autoencoder">Dense Autoencoder</SelectItem>
                <SelectItem value="XG boost">XGBoost</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Anomaly List */}
          <ScrollArea className="h-[600px]">
            <div className="space-y-4">
              {filteredAnomalies.length === 0 ? (
                <Card>
                  <CardContent className="flex flex-col items-center justify-center py-12">
                    <CheckCircle className="h-12 w-12 text-green-500 mb-4" />
                    <p className="text-muted-foreground text-center">
                      {searchTerm || statusFilter !== "all" || severityFilter !== "all" || modelFilter !== "all"
                        ? "No anomalies match your current filters."
                        : "No anomalies detected. All systems normal."}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                filteredAnomalies.map((anomaly) => (
                  <Card
                    key={anomaly.alert_id}
                    className={`transition-all hover:shadow-md ${
                      anomaly.status === "new" ? "border-red-200 bg-red-50/30" : ""
                    }`}
                  >
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          {getStatusIcon(anomaly.status)}
                          <div className="flex items-center gap-2">
                            {getModelIcon(anomaly.model_name)}
                            <span>Patient #{anomaly.patient_id}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={getSeverityColor(anomaly.severity)}>{anomaly.severity}</Badge>
                          <Badge variant="outline">{anomaly.model_name}</Badge>
                          <Button size="sm" variant="outline" onClick={() => openAnomalyDetails(anomaly)}>
                            <Eye className="h-4 w-4 mr-1" />
                            Details
                          </Button>
                        </div>
                      </CardTitle>
                      <CardDescription>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                          <span>Detected: {new Date(anomaly.detected_at).toLocaleString()}</span>
                          <span>Score: {Number(anomaly.anomaly_score || 0).toFixed(3)}</span>
                          <span>Threshold: {Number(anomaly.threshold || 0).toFixed(3)}</span>
                        </div>
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <p className="text-sm text-muted-foreground">{getModelDescription(anomaly.model_name)}</p>
                        {anomaly.status !== "resolved" && (
                          <div className="flex gap-2">
                            {anomaly.status === "new" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => updateAnomalyStatus(anomaly.alert_id, "acknowledged")}
                              >
                                <Clock className="h-4 w-4 mr-1" />
                                Acknowledge
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => updateAnomalyStatus(anomaly.alert_id, "resolved")}
                            >
                              <CheckCircle className="h-4 w-4 mr-1" />
                              Resolve
                            </Button>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="models" className="space-y-4">
          <div className="grid gap-4">
            {stats &&
              Object.entries(stats.by_model).map(([modelName, count]) => (
                <Card key={modelName}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      {getModelIcon(modelName)}
                      {modelName}
                    </CardTitle>
                    <CardDescription>{getModelDescription(modelName)}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Total Anomalies Detected</span>
                      <Badge variant="outline">{count}</Badge>
                    </div>
                  </CardContent>
                </Card>
              ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Anomaly Detail Modal */}
      <Dialog open={isDetailModalOpen} onOpenChange={setIsDetailModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedAnomaly && getModelIcon(selectedAnomaly.model_name)}
              Anomaly Details - Alert #{selectedAnomaly?.alert_id}
            </DialogTitle>
            <DialogDescription>
              Detailed information about the detected anomaly and recommended actions
            </DialogDescription>
          </DialogHeader>

          {selectedAnomaly && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <h4 className="font-medium mb-2">Patient Information</h4>
                  <p className="text-sm text-muted-foreground">Patient ID: #{selectedAnomaly.patient_id}</p>
                </div>
                <div>
                  <h4 className="font-medium mb-2">Detection Model</h4>
                  <p className="text-sm text-muted-foreground">
                    {selectedAnomaly.model_name} (ID: {selectedAnomaly.model_id})
                  </p>
                </div>
                <div>
                  <h4 className="font-medium mb-2">Anomaly Score</h4>
                  <p className="text-sm text-muted-foreground">
                    {Number(selectedAnomaly.anomaly_score || 0).toFixed(4)} (Threshold:{" "}
                    {Number(selectedAnomaly.threshold || 0).toFixed(4)})
                  </p>
                </div>
                <div>
                  <h4 className="font-medium mb-2">Detection Time</h4>
                  <p className="text-sm text-muted-foreground">
                    {new Date(selectedAnomaly.detected_at).toLocaleString()}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-2">Model Description</h4>
                <p className="text-sm text-muted-foreground">{getModelDescription(selectedAnomaly.model_name)}</p>
              </div>

              <div className="flex items-center justify-between pt-4 border-t">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">Current Status:</span>
                  <Badge variant={getSeverityColor(selectedAnomaly.severity)}>{selectedAnomaly.severity}</Badge>
                  <Badge
                    variant={selectedAnomaly.status === "new" ? "destructive" : "secondary"}
                    className="flex items-center gap-1"
                  >
                    {getStatusIcon(selectedAnomaly.status)}
                    {selectedAnomaly.status}
                  </Badge>
                </div>
                {selectedAnomaly.status !== "resolved" && (
                  <div className="flex gap-2">
                    {selectedAnomaly.status === "new" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          updateAnomalyStatus(selectedAnomaly.alert_id, "acknowledged")
                          setIsDetailModalOpen(false)
                        }}
                      >
                        Acknowledge
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => {
                        updateAnomalyStatus(selectedAnomaly.alert_id, "resolved")
                        setIsDetailModalOpen(false)
                      }}
                    >
                      Mark Resolved
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

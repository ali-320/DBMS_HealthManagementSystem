"use client"

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { AlertTriangle, Heart, Users, Search, Eye, Plus, Cpu, Wifi } from "lucide-react"
import { Toaster } from "@/components/ui/sonner"
import { PatientDetailsModal } from "@/components/patient-details-modal"
import { AddPatientDialog } from "@/components/add-patient-dialog"
import { AlertsPanel } from "@/components/alerts-panel"
import { DevicesPanel } from "@/components/devices-panel"
import { MonitoringPanel } from "@/components/monitoring-panel"
import { AlertSystem } from "@/components/alert-system"
import type { AlertItem, Device, MonitoringDevice, Patient } from "@/lib/type"
import { formatDateTime } from "@/lib/format"

export default function PatientManagementSystem() {
  const [patients, setPatients] = useState<Patient[]>([])
  const [alerts, setAlerts] = useState<AlertItem[]>([])
  const [devices, setDevices] = useState<Device[]>([])
  const [monitoringDevices, setMonitoringDevices] = useState<MonitoringDevice[]>([])
  const [activeTab, setActiveTab] = useState("patients")
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null)
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false)
  const [isAddPatientOpen, setIsAddPatientOpen] = useState(false)

  const fetchPatients = useCallback(async () => {
    try {
      const response = await fetch("/api/patients")
      if (!response.ok) return
      setPatients(await response.json())
    } catch (error) {
      console.error("Error fetching patients:", error)
    }
  }, [])

  const fetchAlerts = useCallback(async () => {
    try {
      const response = await fetch("/api/alerts?limit=100")
      if (!response.ok) return
      setAlerts(await response.json())
    } catch (error) {
      console.error("Error fetching alerts:", error)
    }
  }, [])

  const fetchDevices = useCallback(async () => {
    try {
      const response = await fetch("/api/devices")
      if (!response.ok) return
      setDevices(await response.json())
    } catch (error) {
      console.error("Error fetching devices:", error)
    }
  }, [])

  const fetchMonitoring = useCallback(async () => {
    try {
      const response = await fetch("/api/monitoring")
      if (!response.ok) return
      setMonitoringDevices(await response.json())
    } catch (error) {
      console.error("Error fetching monitoring devices:", error)
    }
  }, [])

  const fetchAll = useCallback(async () => {
    await Promise.all([fetchPatients(), fetchAlerts(), fetchDevices(), fetchMonitoring()])
  }, [fetchPatients, fetchAlerts, fetchDevices, fetchMonitoring])

  useEffect(() => {
    fetchAll().finally(() => setLoading(false))
    const interval = setInterval(fetchAll, 5000)
    return () => clearInterval(interval)
  }, [fetchAll])

  // Open a tab from the URL, for example /?tab=monitoring after leaving a device page.
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab")
    if (tab && ["patients", "monitoring", "alerts", "devices"].includes(tab)) {
      setActiveTab(tab)
    }
  }, [])

  // Device cards show live vitals, so refresh them faster while the Monitoring tab is open.
  useEffect(() => {
    if (activeTab !== "monitoring") return
    fetchMonitoring()
    const interval = setInterval(fetchMonitoring, 2000)
    return () => clearInterval(interval)
  }, [activeTab, fetchMonitoring])

  const handleTabChange = (value: string) => {
    setActiveTab(value)
    const url = new URL(window.location.href)
    if (value === "patients") url.searchParams.delete("tab")
    else url.searchParams.set("tab", value)
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`)
  }

  const filteredPatients = patients.filter((patient) => {
    const term = searchTerm.trim().toLowerCase()
    if (!term) return true
    return (
      patient.full_name.toLowerCase().includes(term) ||
      String(patient.patient_id).includes(term) ||
      (patient.patient_code || "").toLowerCase().includes(term) ||
      (patient.phone || "").toLowerCase().includes(term)
    )
  })

  const activeAlerts = alerts.filter((alert) => !alert.acknowledged)
  const onlineDevices = devices.filter((device) => device.status === "online")

  const openPatientDetails = (patientId: number) => {
    setSelectedPatientId(patientId)
    setIsPatientModalOpen(true)
  }

  const closePatientDetails = () => {
    setIsPatientModalOpen(false)
    setSelectedPatientId(null)
    fetchAll()
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Heart className="h-8 w-8 animate-pulse text-red-500 mx-auto mb-4" />
          <p className="text-gray-600">Loading patient management system...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">Patient Management System</h1>
              <p className="text-gray-600">
                Doctor dashboard for live ECG and SpO2 monitoring, alerts, and patient clinical records
              </p>
            </div>
            <AlertSystem onNewAlerts={fetchAll} />
          </div>
        </div>

        {/* Active alert banner */}
        {activeAlerts.length > 0 && (
          <div className="mb-6 rounded-md border border-red-200 bg-red-50 p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />
            <div className="text-sm text-red-800">
              <strong>
                {activeAlerts.length} active alert{activeAlerts.length === 1 ? "" : "s"}.
              </strong>{" "}
              Open the Alerts tab to review and acknowledge them.
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Patients</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{patients.length}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Alerts</CardTitle>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">{activeAlerts.length}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Devices Online</CardTitle>
              <Wifi className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {onlineDevices.length} <span className="text-base font-normal text-muted-foreground">/ {devices.length}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main tabs */}
        <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="patients">Patients</TabsTrigger>
            <TabsTrigger value="monitoring">Monitoring</TabsTrigger>
            <TabsTrigger value="alerts">Alerts ({activeAlerts.length})</TabsTrigger>
            <TabsTrigger value="devices">Devices ({devices.length})</TabsTrigger>
          </TabsList>

          {/* ===== Patients ===== */}
          <TabsContent value="patients" className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <h2 className="text-xl font-semibold">Patient Records</h2>
              <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <Input
                    placeholder="Search by name, ID, phone..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 w-full sm:w-64"
                  />
                </div>
                <Button onClick={() => setIsAddPatientOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add New Patient
                </Button>
              </div>
            </div>

            <div className="grid gap-4">
              {filteredPatients.length === 0 ? (
                <Card>
                  <CardContent className="flex flex-col items-center justify-center py-12">
                    <Users className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-muted-foreground text-center">
                      {searchTerm ? "No patients match your search." : "No patients registered yet."}
                    </p>
                    {!searchTerm && (
                      <Button className="mt-4" onClick={() => setIsAddPatientOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />
                        Add First Patient
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ) : (
                filteredPatients.map((patient) => (
                  <Card key={patient.patient_id} className="hover:shadow-md transition-shadow">
                    <CardHeader>
                      <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {patient.full_name}{" "}
                          <span className="text-base font-normal text-muted-foreground">#{patient.patient_id}</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {patient.active_alerts ? (
                            <Badge variant="destructive">{patient.active_alerts} active alert{patient.active_alerts === 1 ? "" : "s"}</Badge>
                          ) : null}
                          {patient.device_id ? (
                            <Badge variant={patient.device_online ? "default" : "outline"}>
                              <Cpu className="h-3 w-3" />
                              {patient.device_id}
                              {patient.device_online ? " · online" : ""}
                            </Badge>
                          ) : (
                            <Badge variant="outline">No device</Badge>
                          )}
                          <Button size="sm" variant="outline" onClick={() => openPatientDetails(patient.patient_id)}>
                            <Eye className="h-4 w-4 mr-2" />
                            View Details
                          </Button>
                        </div>
                      </CardTitle>
                      <CardDescription>
                        {[
                          patient.patient_code ? `Code ${patient.patient_code}` : null,
                          patient.age !== null ? `${patient.age} years` : null,
                          patient.gender,
                          patient.phone,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "No demographic details"}
                        {" · "}
                        {patient.reading_count ? `${patient.reading_count} readings` : "No readings"}
                        {" · "}
                        {patient.last_reading_at
                          ? `Last reading: ${formatDateTime(patient.last_reading_at)}`
                          : `Registered: ${formatDateTime(patient.created_at)}`}
                      </CardDescription>
                    </CardHeader>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

          {/* ===== Monitoring ===== */}
          <TabsContent value="monitoring" className="space-y-6">
            <MonitoringPanel devices={monitoringDevices} />
          </TabsContent>

          {/* ===== Alerts ===== */}
          <TabsContent value="alerts" className="space-y-6">
            <AlertsPanel alerts={alerts} onRefresh={fetchAll} />
          </TabsContent>

          {/* ===== Devices ===== */}
          <TabsContent value="devices" className="space-y-6">
            <DevicesPanel devices={devices} patients={patients} onRefresh={fetchAll} />
          </TabsContent>
        </Tabs>

        <AddPatientDialog open={isAddPatientOpen} onOpenChange={setIsAddPatientOpen} onCreated={fetchAll} />

        <PatientDetailsModal
          patientId={selectedPatientId}
          isOpen={isPatientModalOpen}
          onClose={closePatientDetails}
          onDataChanged={fetchAll}
        />

        <Toaster />
      </div>
    </div>
  )
}

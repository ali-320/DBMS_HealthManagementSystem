"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { AlertTriangle, Heart, Users, Activity, Search, Eye, Plus } from "lucide-react"
import { PatientDetailsModal } from "@/components/patient-details-modal"
import { VitalsDashboard } from "@/components/vitals-dashboard"
import { AnomalyMonitor } from "@/components/anomaly-monitor"
import { AlertSystem } from "@/components/alert-system"
import { Toaster } from "sonner"
import type { AnomalyAlert } from "@/lib/type"

interface Patient {
  patient_id: number
  created_at: string
  record_count: number
  last_record_date: string
}

export default function MedicalDashboard() {
  const [patients, setPatients] = useState<Patient[]>([])
  const [filteredPatients, setFilteredPatients] = useState<Patient[]>([])
  const [anomalies, setAnomalies] = useState<AnomalyAlert[]>([])
  const [loading, setLoading] = useState(true)
  const [newAnomalies, setNewAnomalies] = useState<AnomalyAlert[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null)
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false)

  useEffect(() => {
    fetchPatients()
    fetchAnomalies()

    // Poll for new anomalies every 30 seconds
    const interval = setInterval(checkForNewAnomalies, 30000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    // Filter patients based on search term
    const filtered = patients.filter(
      (patient) =>
        patient.patient_id.toString().includes(searchTerm) ||
        new Date(patient.created_at).toLocaleDateString().includes(searchTerm),
    )
    setFilteredPatients(filtered)
  }, [patients, searchTerm])

  const fetchPatients = async () => {
    try {
      const response = await fetch("/api/patients")
      const data = await response.json()
      setPatients(data)
    } catch (error) {
      console.error("Error fetching patients:", error)
    }
  }

  const fetchAnomalies = async () => {
    try {
      const response = await fetch("/api/anomalies?limit=20")
      const data = await response.json()
      setAnomalies(data)
      setLoading(false)
    } catch (error) {
      console.error("Error fetching anomalies:", error)
      setLoading(false)
    }
  }

  const checkForNewAnomalies = async () => {
    try {
      const response = await fetch("/api/anomalies?status=new&limit=10")
      const data = await response.json()

      // Check if there are new anomalies since last check
      const newAlerts = data.filter(
        (anomaly: AnomalyAlert) => !anomalies.some((existing) => existing.alert_id === anomaly.alert_id),
      )

      if (newAlerts.length > 0) {
        setNewAnomalies(newAlerts)
        // Refresh the full anomalies list
        fetchAnomalies()
      }
    } catch (error) {
      console.error("Error checking for new anomalies:", error)
    }
  }

  const handleNewAnomalies = (anomalies: AnomalyAlert[]) => {
    setNewAnomalies((prev) => [...anomalies, ...prev])
    fetchAnomalies() // Refresh the main anomaly list
  }

  const createNewPatient = async () => {
    try {
      const response = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })

      if (response.ok) {
        fetchPatients() // Refresh the list
      }
    } catch (error) {
      console.error("Error creating patient:", error)
    }
  }

  const openPatientDetails = (patientId: number) => {
    setSelectedPatientId(patientId)
    setIsPatientModalOpen(true)
  }

  const closePatientDetails = () => {
    setIsPatientModalOpen(false)
    setSelectedPatientId(null)
  }

  const handlePatientDataAdded = () => {
    fetchPatients() // Refresh patient list to update record counts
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

  const getModelIcon = (modelName: string) => {
    if (modelName.includes("Isolation")) return "🌲"
    if (modelName.includes("Autoencoder")) return "🧠"
    if (modelName.includes("XGBoost")) return "⚡"
    return "🤖"
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Heart className="h-8 w-8 animate-pulse text-red-500 mx-auto mb-4" />
          <p className="text-gray-600">Loading medical dashboard...</p>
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
              <h1 className="text-3xl font-bold text-gray-900 mb-2">AI Health Monitoring Dashboard</h1>
              <p className="text-gray-600">Monitor patient vitals and AI-detected anomalies</p>
            </div>
            {/* Added real-time alert system to header */}
            <AlertSystem onNewAnomalies={handleNewAnomalies} />
          </div>
        </div>

        {/* New Anomaly Alerts */}
        {newAnomalies.length > 0 && (
          <Alert className="mb-6 border-red-200 bg-red-50">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            <AlertDescription className="text-red-800">
              <strong>
                {newAnomalies.length} new anomal{newAnomalies.length === 1 ? "y" : "ies"} detected!
              </strong>{" "}
              Check the Anomaly Monitor tab for details.
            </AlertDescription>
          </Alert>
        )}

        {/* Stats Cards */}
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
              <CardTitle className="text-sm font-medium">Active Anomalies</CardTitle>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">
                {anomalies.filter((a) => a.status === "new").length}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">AI Models Active</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">3</div>
              <p className="text-xs text-muted-foreground">Isolation Forest, Autoencoder, XGBoost</p>
            </CardContent>
          </Card>
        </div>

        {/* Main Content Tabs */}
        <Tabs defaultValue="patients" className="space-y-6">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="patients">Patient Management</TabsTrigger>
            <TabsTrigger value="vitals">Vitals Dashboard</TabsTrigger>
            <TabsTrigger value="anomalies">Anomaly Monitor</TabsTrigger>
          </TabsList>

          <TabsContent value="patients" className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <h2 className="text-xl font-semibold">Patient Records</h2>
              <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <Input
                    placeholder="Search patients..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 w-full sm:w-64"
                  />
                </div>
                <Button onClick={createNewPatient}>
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
                      {searchTerm ? "No patients found matching your search." : "No patients registered yet."}
                    </p>
                    {!searchTerm && (
                      <Button className="mt-4" onClick={createNewPatient}>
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
                      <CardTitle className="flex items-center justify-between">
                        <span>Patient #{patient.patient_id}</span>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{patient.record_count} records</Badge>
                          <Button size="sm" variant="outline" onClick={() => openPatientDetails(patient.patient_id)}>
                            <Eye className="h-4 w-4 mr-2" />
                            View Details
                          </Button>
                        </div>
                      </CardTitle>
                      <CardDescription>
                        Created: {new Date(patient.created_at).toLocaleDateString()}
                        {patient.last_record_date && (
                          <span className="ml-4">
                            Last Record: {new Date(patient.last_record_date).toLocaleDateString()}
                          </span>
                        )}
                      </CardDescription>
                    </CardHeader>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="vitals" className="space-y-6">
            <VitalsDashboard />
          </TabsContent>

          <TabsContent value="anomalies" className="space-y-6">
            <AnomalyMonitor />
          </TabsContent>
        </Tabs>

        {/* Patient Details Modal */}
        <PatientDetailsModal
          patientId={selectedPatientId}
          isOpen={isPatientModalOpen}
          onClose={closePatientDetails}
          onDataAdded={handlePatientDataAdded}
        />

        {/* Toast notifications */}
        <Toaster />
      </div>
    </div>
  )
}

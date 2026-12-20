"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Legend, ResponsiveContainer, BarChart, Bar } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Heart, TrendingUp, Activity, AlertCircle } from "lucide-react"

interface Patient {
  patient_id: number
  created_at: string
  record_count: number
}

interface HeartData {
  record_id: number
  patient_id: number
  age: number
  sex: string
  chest_pain_type: number
  resting_bp: number
  cholesterol: number
  fasting_bs: number
  resting_ecg: number
  max_hr: number
  exercise_angina: number
  oldpeak: number
  st_slope: number
  target: number
  created_at: string
}

interface VitalStats {
  avg_resting_bp: number
  avg_cholesterol: number
  avg_max_hr: number
  avg_oldpeak: number
  heart_disease_risk: number
  total_records: number
  latest_record_date: string
}

export function VitalsDashboard() {
  const [patients, setPatients] = useState<Patient[]>([])
  const [selectedPatientId, setSelectedPatientId] = useState<string>("")
  const [heartData, setHeartData] = useState<HeartData[]>([])
  const [vitalStats, setVitalStats] = useState<VitalStats | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetchPatients()
  }, [])

  useEffect(() => {
    if (selectedPatientId) {
      fetchPatientData()
    }
  }, [selectedPatientId])

  const fetchPatients = async () => {
    try {
      const response = await fetch("/api/patients")
      const data = await response.json()
      setPatients(data.filter((p: Patient) => p.record_count > 0))
    } catch (error) {
      console.error("Error fetching patients:", error)
    }
  }

  const fetchPatientData = async () => {
    if (!selectedPatientId) return

    setLoading(true)
    try {
      const response = await fetch(`/api/patients/${selectedPatientId}/heart-data`)
      const data = await response.json()
      setHeartData(data)

      // Calculate vital statistics
      if (data.length > 0) {
        const stats = calculateVitalStats(data)
        setVitalStats(stats)
      }
    } catch (error) {
      console.error("Error fetching patient data:", error)
    } finally {
      setLoading(false)
    }
  }

  const calculateVitalStats = (data: HeartData[]): VitalStats => {
    const totalRecords = data.length
    const avgRestingBP = data.reduce((sum, record) => sum + record.resting_bp, 0) / totalRecords
    const avgCholesterol = data.reduce((sum, record) => sum + record.cholesterol, 0) / totalRecords
    const avgMaxHR = data.reduce((sum, record) => sum + record.max_hr, 0) / totalRecords
    const avgOldpeak = data.reduce((sum, record) => sum + record.oldpeak, 0) / totalRecords
    const heartDiseaseCount = data.filter((record) => record.target === 1).length
    const heartDiseaseRisk = (heartDiseaseCount / totalRecords) * 100

    return {
      avg_resting_bp: Math.round(avgRestingBP),
      avg_cholesterol: Math.round(avgCholesterol),
      avg_max_hr: Math.round(avgMaxHR),
      avg_oldpeak: Math.round(avgOldpeak * 100) / 100,
      heart_disease_risk: Math.round(heartDiseaseRisk),
      total_records: totalRecords,
      latest_record_date: data[0]?.created_at || "",
    }
  }

  const prepareChartData = () => {
    return heartData
      .map((record, index) => ({
        record: `Record ${index + 1}`,
        date: new Date(record.created_at).toLocaleDateString(),
        restingBP: record.resting_bp,
        cholesterol: record.cholesterol,
        maxHR: record.max_hr,
        oldpeak: record.oldpeak,
        heartDisease: record.target,
      }))
      .reverse() // Show chronological order
  }

  const getVitalStatus = (value: number, type: string) => {
    switch (type) {
      case "bp":
        if (value < 120) return { status: "normal", color: "text-green-600" }
        if (value < 140) return { status: "elevated", color: "text-yellow-600" }
        return { status: "high", color: "text-red-600" }
      case "cholesterol":
        if (value < 200) return { status: "normal", color: "text-green-600" }
        if (value < 240) return { status: "borderline", color: "text-yellow-600" }
        return { status: "high", color: "text-red-600" }
      case "hr":
        if (value >= 60 && value <= 100) return { status: "normal", color: "text-green-600" }
        return { status: "abnormal", color: "text-yellow-600" }
      default:
        return { status: "unknown", color: "text-gray-600" }
    }
  }

  const chartData = prepareChartData()

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-xl font-semibold">Patient Vitals Analysis</h2>
        <div className="w-full sm:w-64">
          <Select value={selectedPatientId} onValueChange={setSelectedPatientId}>
            <SelectTrigger>
              <SelectValue placeholder="Select a patient" />
            </SelectTrigger>
            <SelectContent>
              {patients.map((patient) => (
                <SelectItem key={patient.patient_id} value={patient.patient_id.toString()}>
                  Patient #{patient.patient_id} ({patient.record_count} records)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!selectedPatientId ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Heart className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground text-center">Select a patient to view their vitals dashboard</p>
          </CardContent>
        </Card>
      ) : loading ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Activity className="h-8 w-8 animate-pulse text-blue-500 mb-4" />
            <p className="text-muted-foreground">Loading patient vitals...</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Vital Statistics Cards */}
          {vitalStats && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Avg Resting BP</CardTitle>
                  <Heart className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{vitalStats.avg_resting_bp}</div>
                  <p className={`text-xs ${getVitalStatus(vitalStats.avg_resting_bp, "bp").color}`}>
                    {getVitalStatus(vitalStats.avg_resting_bp, "bp").status}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Avg Cholesterol</CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{vitalStats.avg_cholesterol}</div>
                  <p className={`text-xs ${getVitalStatus(vitalStats.avg_cholesterol, "cholesterol").color}`}>
                    {getVitalStatus(vitalStats.avg_cholesterol, "cholesterol").status}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Avg Max HR</CardTitle>
                  <Activity className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{vitalStats.avg_max_hr}</div>
                  <p className={`text-xs ${getVitalStatus(vitalStats.avg_max_hr, "hr").color}`}>
                    {getVitalStatus(vitalStats.avg_max_hr, "hr").status}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Heart Disease Risk</CardTitle>
                  <AlertCircle className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-red-600">{vitalStats.heart_disease_risk}%</div>
                  <p className="text-xs text-muted-foreground">{vitalStats.total_records} records analyzed</p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Blood Pressure & Heart Rate Trends */}
            <Card>
              <CardHeader>
                <CardTitle>Blood Pressure & Heart Rate Trends</CardTitle>
                <CardDescription>Track cardiovascular metrics over time</CardDescription>
              </CardHeader>
              <CardContent>
                <ChartContainer
                  config={{
                    restingBP: {
                      label: "Resting BP",
                      color: "hsl(var(--chart-1))",
                    },
                    maxHR: {
                      label: "Max Heart Rate",
                      color: "hsl(var(--chart-2))",
                    },
                  }}
                  className="h-[300px]"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="record" />
                      <YAxis />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="restingBP"
                        stroke="var(--color-restingBP)"
                        name="Resting BP (mmHg)"
                      />
                      <Line type="monotone" dataKey="maxHR" stroke="var(--color-maxHR)" name="Max Heart Rate (bpm)" />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartContainer>
              </CardContent>
            </Card>

            {/* Cholesterol & Oldpeak Trends */}
            <Card>
              <CardHeader>
                <CardTitle>Cholesterol & ST Depression</CardTitle>
                <CardDescription>Monitor cholesterol levels and ST depression</CardDescription>
              </CardHeader>
              <CardContent>
                <ChartContainer
                  config={{
                    cholesterol: {
                      label: "Cholesterol",
                      color: "hsl(var(--chart-3))",
                    },
                    oldpeak: {
                      label: "ST Depression",
                      color: "hsl(var(--chart-4))",
                    },
                  }}
                  className="h-[300px]"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="record" />
                      <YAxis yAxisId="left" />
                      <YAxis yAxisId="right" orientation="right" />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Legend />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="cholesterol"
                        stroke="var(--color-cholesterol)"
                        name="Cholesterol (mg/dl)"
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="oldpeak"
                        stroke="var(--color-oldpeak)"
                        name="ST Depression"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartContainer>
              </CardContent>
            </Card>

            {/* Heart Disease Risk Analysis */}
            <Card>
              <CardHeader>
                <CardTitle>Heart Disease Risk Analysis</CardTitle>
                <CardDescription>Historical diagnosis patterns</CardDescription>
              </CardHeader>
              <CardContent>
                <ChartContainer
                  config={{
                    heartDisease: {
                      label: "Heart Disease",
                      color: "hsl(var(--chart-5))",
                    },
                  }}
                  className="h-[300px]"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="record" />
                      <YAxis domain={[0, 1]} />
                      <ChartTooltip
                        content={<ChartTooltipContent />}
                        formatter={(value: any) => [value === 1 ? "Present" : "Absent", "Heart Disease"]}
                      />
                      <Bar dataKey="heartDisease" fill="var(--color-heartDisease)" name="Heart Disease" />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartContainer>
              </CardContent>
            </Card>

            {/* Latest Record Summary */}
            <Card>
              <CardHeader>
                <CardTitle>Latest Record Summary</CardTitle>
                <CardDescription>
                  Most recent data from{" "}
                  {vitalStats?.latest_record_date && new Date(vitalStats.latest_record_date).toLocaleDateString()}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {heartData.length > 0 && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="font-medium">Age:</span> {heartData[0].age}
                      </div>
                      <div>
                        <span className="font-medium">Sex:</span> {heartData[0].sex === "M" ? "Male" : "Female"}
                      </div>
                      <div>
                        <span className="font-medium">Resting BP:</span> {heartData[0].resting_bp} mmHg
                      </div>
                      <div>
                        <span className="font-medium">Cholesterol:</span> {heartData[0].cholesterol} mg/dl
                      </div>
                      <div>
                        <span className="font-medium">Max HR:</span> {heartData[0].max_hr} bpm
                      </div>
                      <div>
                        <span className="font-medium">ST Depression:</span> {heartData[0].oldpeak}
                      </div>
                    </div>
                    <div className="pt-4 border-t">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">Heart Disease Status:</span>
                        <Badge variant={heartData[0].target === 1 ? "destructive" : "secondary"}>
                          {heartData[0].target === 1 ? "Present" : "Absent"}
                        </Badge>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

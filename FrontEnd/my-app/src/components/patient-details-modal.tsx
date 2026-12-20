"use client"

import type React from "react"
import { toast } from "sonner"
import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Heart, Plus, Calendar, Activity } from "lucide-react"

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
  updated_at: string
}

interface PatientDetailsModalProps {
  patientId: number | null
  isOpen: boolean
  onClose: () => void
  onDataAdded: () => void
}

export function PatientDetailsModal({ patientId, isOpen, onClose, onDataAdded }: PatientDetailsModalProps) {
  const [heartData, setHeartData] = useState<HeartData[]>([])
  const [loading, setLoading] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)

  const [formData, setFormData] = useState({
    age: "",
    sex: "",
    chest_pain_type: "",
    resting_bp: "",
    cholesterol: "",
    fasting_bs: "",
    resting_ecg: "",
    max_hr: "",
    exercise_angina: "",
    oldpeak: "",
    st_slope: "",
    target: "",
  })

  useEffect(() => {
    if (patientId && isOpen) {
      fetchHeartData()
    }
  }, [patientId, isOpen])

  const fetchHeartData = async () => {
    if (!patientId) return

    setLoading(true)
    try {
      const response = await fetch(`/api/patients/${patientId}/heart-data`)
      const data = await response.json()
      setHeartData(data)
    } catch (error) {
      console.error("Error fetching heart data:", error)
      toast.error("Error", {
        description: "Failed to fetch patient data",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!patientId) return

    try {
      const response = await fetch(`/api/patients/${patientId}/heart-data`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age: Number.parseInt(formData.age),
          sex: formData.sex,
          chest_pain_type: Number.parseInt(formData.chest_pain_type),
          resting_bp: Number.parseInt(formData.resting_bp),
          cholesterol: Number.parseInt(formData.cholesterol),
          fasting_bs: Number.parseInt(formData.fasting_bs),
          resting_ecg: Number.parseInt(formData.resting_ecg),
          max_hr: Number.parseInt(formData.max_hr),
          exercise_angina: Number.parseInt(formData.exercise_angina),
          oldpeak: Number.parseFloat(formData.oldpeak),
          st_slope: Number.parseInt(formData.st_slope),
          target: Number.parseInt(formData.target),
        }),
      })

      if (response.ok) {
        toast.success("Success", {
          description: "Heart data added successfully",
        })
        setShowAddForm(false)
        setFormData({
          age: "",
          sex: "",
          chest_pain_type: "",
          resting_bp: "",
          cholesterol: "",
          fasting_bs: "",
          resting_ecg: "",
          max_hr: "",
          exercise_angina: "",
          oldpeak: "",
          st_slope: "",
          target: "",
        })
        fetchHeartData()
        onDataAdded()
      } else {
        throw new Error("Failed to add heart data")
      }
    } catch (error) {
      console.error("Error adding heart data:", error)
      toast.error("Error", {
        description: "Failed to add heart data",
      })
    }
  }

  const getChestPainType = (type: number) => {
    const types = ["Typical Angina", "Atypical Angina", "Non-Anginal Pain", "Asymptomatic"]
    return types[type] || "Unknown"
  }

  const getRestingECG = (ecg: number) => {
    const types = ["Normal", "ST-T Wave Abnormality", "Left Ventricular Hypertrophy"]
    return types[ecg] || "Unknown"
  }

  const getSTSlope = (slope: number) => {
    const types = ["Upsloping", "Flat", "Downsloping"]
    return types[slope] || "Unknown"
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Heart className="h-5 w-5 text-red-500" />
            Patient #{patientId} - Medical Records
          </DialogTitle>
          <DialogDescription>View and manage patient heart data records</DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="records" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="records">Medical Records ({heartData.length})</TabsTrigger>
            <TabsTrigger value="add">Add New Record</TabsTrigger>
          </TabsList>

          <TabsContent value="records" className="space-y-4">
            <ScrollArea className="h-[500px] pr-4">
              {loading ? (
                <div className="flex items-center justify-center h-32">
                  <div className="text-center">
                    <Activity className="h-8 w-8 animate-pulse text-blue-500 mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">Loading records...</p>
                  </div>
                </div>
              ) : heartData.length === 0 ? (
                <div className="text-center py-8">
                  <Heart className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">No medical records found for this patient.</p>
                  <Button className="mt-4" onClick={() => setShowAddForm(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add First Record
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {heartData.map((record) => (
                    <Card key={record.record_id}>
                      <CardHeader>
                        <CardTitle className="flex items-center justify-between">
                          <span>Record #{record.record_id}</span>
                          <div className="flex items-center gap-2">
                            <Badge variant={record.target === 1 ? "destructive" : "secondary"}>
                              {record.target === 1 ? "Heart Disease" : "Normal"}
                            </Badge>
                            <Badge variant="outline">
                              <Calendar className="h-3 w-3 mr-1" />
                              {new Date(record.created_at).toLocaleDateString()}
                            </Badge>
                          </div>
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                          <div>
                            <span className="font-medium">Age:</span> {record.age}
                          </div>
                          <div>
                            <span className="font-medium">Sex:</span> {record.sex === "M" ? "Male" : "Female"}
                          </div>
                          <div>
                            <span className="font-medium">Chest Pain:</span> {getChestPainType(record.chest_pain_type)}
                          </div>
                          <div>
                            <span className="font-medium">Resting BP:</span> {record.resting_bp} mmHg
                          </div>
                          <div>
                            <span className="font-medium">Cholesterol:</span> {record.cholesterol} mg/dl
                          </div>
                          <div>
                            <span className="font-medium">Max HR:</span> {record.max_hr} bpm
                          </div>
                          <div>
                            <span className="font-medium">Fasting BS:</span>{" "}
                            {record.fasting_bs ? ">120 mg/dl" : "≤120 mg/dl"}
                          </div>
                          <div>
                            <span className="font-medium">Resting ECG:</span> {getRestingECG(record.resting_ecg)}
                          </div>
                          <div>
                            <span className="font-medium">Exercise Angina:</span>{" "}
                            {record.exercise_angina ? "Yes" : "No"}
                          </div>
                          <div>
                            <span className="font-medium">Oldpeak:</span> {record.oldpeak}
                          </div>
                          <div>
                            <span className="font-medium">ST Slope:</span> {getSTSlope(record.st_slope)}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="add" className="space-y-4">
            <ScrollArea className="h-[500px] pr-4">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="age">Age</Label>
                    <Input
                      id="age"
                      type="number"
                      value={formData.age}
                      onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                      required
                      min="1"
                      max="120"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sex">Sex</Label>
                    <Select value={formData.sex} onValueChange={(value) => setFormData({ ...formData, sex: value })}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select sex" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="M">Male</SelectItem>
                        <SelectItem value="F">Female</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="chest_pain_type">Chest Pain Type</Label>
                    <Select
                      value={formData.chest_pain_type}
                      onValueChange={(value) => setFormData({ ...formData, chest_pain_type: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Typical Angina</SelectItem>
                        <SelectItem value="1">Atypical Angina</SelectItem>
                        <SelectItem value="2">Non-Anginal Pain</SelectItem>
                        <SelectItem value="3">Asymptomatic</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="resting_bp">Resting Blood Pressure (mmHg)</Label>
                    <Input
                      id="resting_bp"
                      type="number"
                      value={formData.resting_bp}
                      onChange={(e) => setFormData({ ...formData, resting_bp: e.target.value })}
                      required
                      min="80"
                      max="200"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="cholesterol">Cholesterol (mg/dl)</Label>
                    <Input
                      id="cholesterol"
                      type="number"
                      value={formData.cholesterol}
                      onChange={(e) => setFormData({ ...formData, cholesterol: e.target.value })}
                      required
                      min="100"
                      max="600"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="fasting_bs">Fasting Blood Sugar</Label>
                    <Select
                      value={formData.fasting_bs}
                      onValueChange={(value) => setFormData({ ...formData, fasting_bs: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select level" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">&lt;=120 mg/dl</SelectItem>
                        <SelectItem value="1">&gt;120 mg/dl</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="resting_ecg">Resting ECG</Label>
                    <Select
                      value={formData.resting_ecg}
                      onValueChange={(value) => setFormData({ ...formData, resting_ecg: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select result" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Normal</SelectItem>
                        <SelectItem value="1">ST-T Wave Abnormality</SelectItem>
                        <SelectItem value="2">Left Ventricular Hypertrophy</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="max_hr">Maximum Heart Rate (bpm)</Label>
                    <Input
                      id="max_hr"
                      type="number"
                      value={formData.max_hr}
                      onChange={(e) => setFormData({ ...formData, max_hr: e.target.value })}
                      required
                      min="60"
                      max="220"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="exercise_angina">Exercise Induced Angina</Label>
                    <Select
                      value={formData.exercise_angina}
                      onValueChange={(value) => setFormData({ ...formData, exercise_angina: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select option" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">No</SelectItem>
                        <SelectItem value="1">Yes</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="oldpeak">Oldpeak (ST Depression)</Label>
                    <Input
                      id="oldpeak"
                      type="number"
                      step="0.1"
                      value={formData.oldpeak}
                      onChange={(e) => setFormData({ ...formData, oldpeak: e.target.value })}
                      required
                      min="0"
                      max="10"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="st_slope">ST Slope</Label>
                    <Select
                      value={formData.st_slope}
                      onValueChange={(value) => setFormData({ ...formData, st_slope: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select slope" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Upsloping</SelectItem>
                        <SelectItem value="1">Flat</SelectItem>
                        <SelectItem value="2">Downsloping</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="target">Heart Disease Diagnosis</Label>
                    <Select
                      value={formData.target}
                      onValueChange={(value) => setFormData({ ...formData, target: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select diagnosis" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">No Heart Disease</SelectItem>
                        <SelectItem value="1">Heart Disease Present</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex justify-end space-x-2 pt-4">
                  <Button type="button" variant="outline" onClick={() => setShowAddForm(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Add Heart Data Record</Button>
                </div>
              </form>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

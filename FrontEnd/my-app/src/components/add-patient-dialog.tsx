"use client"

import type React from "react"
import { useState } from "react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ScrollArea } from "@/components/ui/scroll-area"

interface AddPatientDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}

const EMPTY_FORM = {
  full_name: "",
  patient_code: "",
  age: "",
  gender: "",
  phone: "",
  blood_group: "",
  address: "",
  medical_notes: "",
}

export function AddPatientDialog({ open, onOpenChange, onCreated }: AddPatientDialogProps) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const update = (field: keyof typeof EMPTY_FORM, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.full_name.trim()) {
      toast.error("Patient name is required")
      return
    }

    setSaving(true)
    try {
      const response = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: form.full_name,
          patient_code: form.patient_code,
          age: form.age === "" ? null : Number(form.age),
          gender: form.gender || null,
          phone: form.phone,
          blood_group: form.blood_group,
          address: form.address,
          medical_notes: form.medical_notes,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || "Failed to create patient")
      }

      toast.success("Patient added", { description: `${form.full_name.trim()} was added to the system.` })
      setForm(EMPTY_FORM)
      onOpenChange(false)
      onCreated()
    } catch (error) {
      console.error("Error creating patient:", error)
      toast.error("Error", { description: error instanceof Error ? error.message : "Failed to create patient" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh]">
        <DialogHeader>
          <DialogTitle>Add New Patient</DialogTitle>
          <DialogDescription>
            Enter the patient details. Set the device patient ID to match PATIENT_ID in the ESP32 firmware.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[65vh] pr-4">
          <form onSubmit={handleSubmit} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="full_name">Full Name *</Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => update("full_name", e.target.value)}
                placeholder="Patient full name"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="patient_code">Device Patient ID (optional)</Label>
              <Input
                id="patient_code"
                value={form.patient_code}
                onChange={(e) => update("patient_code", e.target.value)}
                placeholder="e.g. PATIENT-8812"
              />
              <p className="text-xs text-muted-foreground">
                Match this to PATIENT_ID in the ESP32 firmware. Leave it empty if you link a device in the Devices tab.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="age">Age</Label>
                <Input
                  id="age"
                  type="number"
                  min="0"
                  max="130"
                  value={form.age}
                  onChange={(e) => update("age", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gender">Gender</Label>
                <Select value={form.gender} onValueChange={(value) => update("gender", value)}>
                  <SelectTrigger id="gender">
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                  placeholder="Contact number"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="blood_group">Blood Group</Label>
                <Input
                  id="blood_group"
                  value={form.blood_group}
                  onChange={(e) => update("blood_group", e.target.value)}
                  placeholder="e.g. O+"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="address">Address</Label>
              <Input
                id="address"
                value={form.address}
                onChange={(e) => update("address", e.target.value)}
                placeholder="Home address"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="medical_notes">Medical Notes</Label>
              <textarea
                id="medical_notes"
                rows={3}
                value={form.medical_notes}
                onChange={(e) => update("medical_notes", e.target.value)}
                placeholder="Known conditions, allergies, medicines..."
                className="w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Add Patient"}
              </Button>
            </div>
          </form>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

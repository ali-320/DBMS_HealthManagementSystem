export interface Patient {
  patient_id: number
  full_name: string
  // ID the ESP32 firmware uses for this patient, for example "PATIENT-8812".
  patient_code: string | null
  age: number | null
  gender: "Male" | "Female" | "Other" | null
  phone: string | null
  blood_group: string | null
  address: string | null
  medical_notes: string | null
  created_at: string
  updated_at: string
  reading_count?: number
  last_reading_at?: string | null
  active_alerts?: number
  device_id?: string | null
  device_online?: boolean
  devices?: Device[]
}

export interface Device {
  device_id: string
  device_name: string | null
  patient_id: number | null
  patient_name?: string | null
  status: "online" | "offline"
  last_seen: string | null
  created_at: string
}

export interface VitalReading {
  reading_id: number
  patient_id: number
  device_id: string
  recorded_at: string
  heart_rate_bpm: number | string | null
  heart_rate_fused_bpm?: number | string | null
  rr_interval_ms: number | string | null
  spo2: number | string | null
  spo2_status?: string | null
  pulse_rate_bpm: number | string | null
  perfusion_index: number | string | null
  rhythm_class: string | null
  arrhythmia_detected?: boolean | null
  hr_pulse_delta_bpm?: number | string | null
  signal_quality_index: number | string | null
  leads_off: boolean
  finger_detected: boolean
  request_id?: string | null
  task_type?: string | null
  device_timestamp_ms?: number | null
  t_device_ms?: number | string | null
  buffered_count?: number | string | null
  ecg_raw_adc?: number | string | null
  ecg_samples: number[] | null
  ecg_unit?: string | null
  ecg_sample_rate_hz?: number | null
  ecg_points?: number | null
}

export interface MonitoringDevice {
  device_id: string
  device_name: string | null
  status: "online" | "offline"
  last_seen: string | null
  created_at: string
  // Patient linked to the device, or the patient from the device's latest reading.
  patient_id: number | null
  patient_name: string | null
  patient_code: string | null
  latest_reading: VitalReading | null
}

export interface AlertItem {
  alert_id: number
  patient_id: number
  reading_id: number | null
  alert_type: string
  severity: "low" | "medium" | "high"
  message: string
  details: Record<string, unknown> | null
  acknowledged: boolean
  created_at: string
  patient_name?: string
}

export interface RecordFieldValue {
  name: string
  value: string
}

export interface ClinicalRecord {
  record_id: number
  patient_id: number
  doctor_name: string | null
  record_type: string
  title: string | null
  notes: string | null
  fields: RecordFieldValue[]
  created_at: string
}

export interface AiAnalysisFeature {
  name: string
  label: string
  value: number
  display_value: string
  source: "profile" | "record"
  source_label: string
}

export interface AiAnalysisModelResult {
  label: string
  flagged: boolean
  score: number
  threshold: number
}

export interface AiAnalysisResult {
  patient_id: number
  generated_at: string
  flagged: boolean
  status: "flagged" | "normal" | "limited"
  flagged_by: string[]
  models: {
    isolation_forest: AiAnalysisModelResult
    autoencoder: AiAnalysisModelResult
  }
  features_used: AiAnalysisFeature[]
  provided_count: number
  total_features: number
  missing_count: number
  note: string
}

export interface AiAnalysisAlertResponse {
  analysis: AiAnalysisResult
  alert_created: boolean
  alert_id: number | null
  message: string
}

export interface Patient {
  patient_id: number
  p_name?: string // Added patient name field to match database schema
  created_at: string
  updated_at: string
}

export interface HeartData {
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

export interface AnomalyAlert {
  alert_id: number
  patient_id: number
  model_id: number
  anomaly_score: number | string // Allow string type from database
  threshold?: number | string // Made optional and allow string type
  detected_at: string
  severity?: "low" | "medium" | "high" // Made optional since not in database
  status: "new" | "acknowledged" | "resolved"
  acknowledged?: boolean // Added acknowledged field from database
  details?: any // Added details field from database
  metadata?: any
  model_name?: string
  model_type?: string
  patient_name?: string // Added patient name for display
  version?: string // Added model version
}

export interface ModelInfo {
  model_id: number
  model_name: string
  model_type: string
  version: string
  created_at: string
  updated_at: string
  is_active: boolean
  hyperparameters?: any
  performance_metrics?: any
}

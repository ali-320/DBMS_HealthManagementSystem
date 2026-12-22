// Build model input features from the patient profile and clinical records.
// The KEMU models expect 35 numeric hospital fields. The doctor enters many
// of these as record fields (for example BP, urea, creatinine). Anything not
// found is left null and later filled with the training median.

import type { ClinicalRecordRow, PatientRow } from "@/lib/store"
import type { AiAnalysisFeature } from "@/lib/type"

export const FEATURE_LABELS: Record<string, string> = {
  age: "Age",
  male: "Male",
  bp: "Blood pressure",
  trestbps: "Resting blood pressure",
  thalach: "Max heart rate",
  oldpeak: "ST depression",
  bgr: "Random blood glucose",
  b_urea: "Blood urea",
  s_cr: "Serum creatinine",
  s_sodium: "Serum sodium",
  s_potassium: "Serum potassium",
  s_chloride: "Serum chloride",
  c_p_k: "CPK",
  ck_mb: "CK-MB",
  esr: "ESR",
  wbc: "WBC",
  rbc: "RBC",
  hemoglobin: "Hemoglobin",
  p_c_v: "PCV",
  m_c_v: "MCV",
  m_c_h: "MCH",
  m_c_h_c: "MCHC",
  platelet_count: "Platelets",
  neutrophil: "Neutrophils",
  lympho: "Lymphocytes",
  monocyte: "Monocytes",
  eosino: "Eosinophils",
  chol: "Cholesterol",
  fbs: "Fasting blood sugar",
  cp: "Chest pain type",
  restecg: "Resting ECG",
  exang: "Exercise angina",
  slope: "ST slope",
  ca: "Major vessels",
  thal: "Thalassemia",
}

// Record field name -> model feature. Names are compared after normalization:
// lower case, and every non-letter/number becomes a space.
const FEATURE_ALIASES: Record<string, string[]> = {
  age: ["age"],
  male: ["gender", "sex", "male"],
  bp: ["bp", "blood pressure", "systolic bp", "systolic blood pressure", "sbp"],
  trestbps: ["trestbps", "resting bp", "resting blood pressure", "resting systolic bp"],
  thalach: ["thalach", "max heart rate", "maximum heart rate", "peak heart rate"],
  oldpeak: ["oldpeak", "st depression", "st segment depression"],
  bgr: [
    "bgr",
    "blood glucose random",
    "random blood sugar",
    "random blood glucose",
    "rbs",
    "blood sugar",
    "blood glucose",
    "glucose",
  ],
  b_urea: ["b urea", "bun", "blood urea", "blood urea nitrogen", "urea"],
  s_cr: ["s cr", "scr", "serum creatinine", "creatinine"],
  s_sodium: ["s sodium", "serum sodium", "sodium", "na"],
  s_potassium: ["s potassium", "serum potassium", "potassium"],
  s_chloride: ["s chloride", "serum chloride", "chloride", "cl"],
  c_p_k: ["c p k", "cpk", "creatine phosphokinase", "creatine kinase"],
  ck_mb: ["ck mb", "ckmb", "ck mb enzyme"],
  esr: ["esr", "erythrocyte sedimentation rate"],
  wbc: ["wbc", "white blood cells", "white blood cell count", "leukocytes", "tlc"],
  rbc: ["rbc", "red blood cells", "red blood cell count"],
  hemoglobin: ["hemoglobin", "haemoglobin", "hb"],
  p_c_v: ["p c v", "pcv", "packed cell volume", "hematocrit", "haematocrit", "hct"],
  m_c_v: ["m c v", "mcv", "mean corpuscular volume"],
  m_c_h: ["m c h", "mch", "mean corpuscular hemoglobin", "mean corpuscular haemoglobin"],
  m_c_h_c: ["m c h c", "mchc", "mean corpuscular hemoglobin concentration"],
  platelet_count: ["platelet count", "platelets", "plt"],
  neutrophil: ["neutrophil", "neutrophils", "neut"],
  lympho: ["lympho", "lymphocyte", "lymphocytes", "lymph"],
  monocyte: ["monocyte", "monocytes", "mono"],
  eosino: ["eosino", "eosinophil", "eosinophils", "eos"],
  chol: ["chol", "cholesterol", "total cholesterol"],
  fbs: ["fbs", "fasting blood sugar", "fasting blood glucose", "fasting glucose"],
  cp: ["cp", "chest pain type"],
  restecg: ["restecg", "resting ecg", "resting electrocardiogram"],
  exang: ["exang", "exercise induced angina", "exercise angina"],
  slope: ["slope", "st slope"],
  ca: ["ca", "major vessels", "number of major vessels"],
  thal: ["thal", "thalassemia", "thalassaemia", "thalassemia test"],
}

const YES_VALUES = new Set(["yes", "true", "positive", "present", "1"])
const NO_VALUES = new Set(["no", "false", "negative", "absent", "0"])

function normalizeFieldName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

const ALIAS_TO_FEATURE = new Map<string, string>()
for (const [feature, aliases] of Object.entries(FEATURE_ALIASES)) {
  ALIAS_TO_FEATURE.set(normalizeFieldName(feature), feature)
  for (const alias of aliases) ALIAS_TO_FEATURE.set(normalizeFieldName(alias), feature)
}

function parseFeatureValue(feature: string, raw: string): number | null {
  const text = raw.trim().toLowerCase()
  if (!text) return null

  if (feature === "male") {
    if (["male", "m", "man"].includes(text)) return 1
    if (["female", "f", "woman"].includes(text)) return 0
    return null
  }
  if (feature === "fbs" || feature === "exang") {
    if (YES_VALUES.has(text)) return 1
    if (NO_VALUES.has(text)) return 0
  }

  // Accept values with units (for example "900 mg/dL") or BP pairs ("120/80").
  const match = text.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/)
  if (!match) return null
  const value = Number(match[0])
  return Number.isFinite(value) ? value : null
}

function formatDisplayValue(value: number): string {
  if (Number.isInteger(value)) return String(value)
  return String(Number(value.toFixed(3)))
}

interface FeatureSource {
  source: "profile" | "record"
  source_label: string
}

export interface BuiltModelFeatures {
  values: Record<string, number | null>
  used: AiAnalysisFeature[]
}

export function buildModelFeatures(
  patient: PatientRow,
  records: ClinicalRecordRow[],
  featureNames: string[],
): BuiltModelFeatures {
  const allowed = new Set(featureNames)
  const values: Record<string, number | null> = {}
  const sources = new Map<string, FeatureSource>()
  for (const name of featureNames) values[name] = null

  const setValue = (name: string, value: number, source: FeatureSource) => {
    if (!allowed.has(name) || values[name] !== null) return
    values[name] = value
    sources.set(name, source)
  }

  // Patient profile first.
  if (patient.age !== null && Number.isFinite(patient.age) && patient.age >= 0 && patient.age <= 130) {
    setValue("age", patient.age, { source: "profile", source_label: "Patient profile" })
  }
  if (patient.gender === "Male") {
    setValue("male", 1, { source: "profile", source_label: "Patient profile" })
  } else if (patient.gender === "Female") {
    setValue("male", 0, { source: "profile", source_label: "Patient profile" })
  }

  // Newest clinical record wins for each field.
  const sortedRecords = [...records].sort(
    (a, b) => b.created_at.localeCompare(a.created_at) || b.record_id - a.record_id,
  )
  for (const record of sortedRecords) {
    for (const field of record.fields) {
      const key = normalizeFieldName(field.name)
      const feature = ALIAS_TO_FEATURE.get(key)
      if (!feature || !allowed.has(feature) || values[feature] !== null) continue
      const value = parseFeatureValue(feature, field.value)
      if (value === null) continue
      setValue(feature, value, {
        source: "record",
        source_label: `Record #${record.record_id} · ${field.name}`,
      })
    }
  }

  const used: AiAnalysisFeature[] = featureNames
    .filter((name) => values[name] !== null && sources.has(name))
    .map((name) => {
      const value = values[name] as number
      const source = sources.get(name) as FeatureSource
      return {
        name,
        label: FEATURE_LABELS[name] ?? name.replace(/_/g, " "),
        value,
        display_value: formatDisplayValue(value),
        source: source.source,
        source_label: source.source_label,
      }
    })

  return { values, used }
}

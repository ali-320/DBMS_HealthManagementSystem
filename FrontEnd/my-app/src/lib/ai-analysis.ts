import { buildModelFeatures } from "@/lib/ai-features"
import { loadKemuModel, scoreKemuFeatures } from "@/lib/ai-models"
import type { ClinicalRecordRow, PatientRow } from "@/lib/store"
import type { AiAnalysisResult } from "@/lib/type"

function roundScore(value: number): number {
  return Number(value.toFixed(6))
}

// Run both local KEMU models on the latest patient profile and clinical
// record values. Live device vitals are not part of the 35 model fields yet.
export async function analyzePatientData(
  patient: PatientRow,
  records: ClinicalRecordRow[],
): Promise<AiAnalysisResult> {
  const model = await loadKemuModel()
  const { values, used } = buildModelFeatures(patient, records, model.feature_names)
  const scores = scoreKemuFeatures(model, values)

  const flaggedBy: string[] = []
  if (scores.isolation_forest.flagged) flaggedBy.push("Isolation Forest")
  if (scores.autoencoder.flagged) flaggedBy.push("Dense Autoencoder")
  const flagged = flaggedBy.length > 0

  const hasClinicalField = used.some((field) => field.name !== "age" && field.name !== "male")
  const status: AiAnalysisResult["status"] = flagged ? "flagged" : hasClinicalField ? "normal" : "limited"
  const totalFeatures = model.feature_names.length

  return {
    patient_id: patient.patient_id,
    generated_at: new Date().toISOString(),
    flagged,
    status,
    flagged_by: flaggedBy,
    models: {
      isolation_forest: {
        label: "Isolation Forest",
        flagged: scores.isolation_forest.flagged,
        score: roundScore(scores.isolation_forest.raw_score),
        threshold: roundScore(scores.isolation_forest.threshold),
      },
      autoencoder: {
        label: "Dense Autoencoder",
        flagged: scores.autoencoder.flagged,
        score: roundScore(scores.autoencoder.reconstruction_error),
        threshold: roundScore(scores.autoencoder.threshold),
      },
    },
    features_used: used,
    provided_count: used.length,
    total_features: totalFeatures,
    missing_count: totalFeatures - used.length,
    note: "Models use patient profile and clinical record fields. Missing fields are filled with training medians. Live SpO2, heart rate, and ECG waveform are not in the 35 training fields yet. Advisory only.",
  }
}

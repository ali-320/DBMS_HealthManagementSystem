import { type NextRequest, NextResponse } from "next/server"
import { analyzePatientData } from "@/lib/ai-analysis"
import { nowIso, readStore, updateStore, type AlertRow } from "@/lib/store"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const dynamic = "force-dynamic"

function findPatientAndRecords(patientId: number) {
  return readStore().then((data) => ({
    patient: data.patients.find((p) => p.patient_id === patientId) ?? null,
    records: data.records.filter((r) => r.patient_id === patientId),
  }))
}

// GET /api/patients/[id]/analysis
// Runs the local Isolation Forest and Autoencoder on the patient profile and
// clinical record fields. Does not change stored data.
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    const { patient, records } = await findPatientAndRecords(patientId)
    if (!patient) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }

    const analysis = await analyzePatientData(patient, records)
    return NextResponse.json(analysis)
  } catch (error) {
    console.error("Error running AI analysis:", error)
    return NextResponse.json(
      {
        error:
          "AI analysis failed. Run models/train_kemu_models.py to create models/kemu/model_export.json.",
      },
      { status: 500 },
    )
  }
}

// POST /api/patients/[id]/analysis
// Body (optional): { create_alert?: boolean }
// Runs the analysis, and when create_alert is true and the models flag the
// patient, adds one unacknowledged "ai_anomaly" alert (same dedupe rule as the
// other alert types).
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params
    const patientId = Number(id)
    if (!Number.isInteger(patientId)) {
      return NextResponse.json({ error: "Invalid patient id" }, { status: 400 })
    }

    let createAlert = false
    try {
      const body: unknown = await request.json()
      if (body && typeof body === "object" && !Array.isArray(body)) {
        createAlert = (body as Record<string, unknown>).create_alert === true
      }
    } catch {
      // Empty body is allowed.
    }

    const { patient, records } = await findPatientAndRecords(patientId)
    if (!patient) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }

    const analysis = await analyzePatientData(patient, records)
    if (!createAlert || !analysis.flagged) {
      return NextResponse.json({
        analysis,
        alert_created: false,
        alert_id: null,
        message: analysis.flagged
          ? "Run the check with create_alert=true to add an alert."
          : "No alert created because the AI check did not flag this patient.",
      })
    }

    const severity: AlertRow["severity"] = analysis.flagged_by.length > 1 ? "high" : "medium"
    type FlagOutcome = { patient_found: boolean; created: boolean; alert_id: number | null }
    const outcome = await updateStore<FlagOutcome>((data) => {
      if (!data.patients.some((p) => p.patient_id === patientId)) {
        return { patient_found: false, created: false, alert_id: null }
      }

      const active = data.alerts.find(
        (a) => a.patient_id === patientId && a.alert_type === "ai_anomaly" && !a.acknowledged,
      )
      if (active) {
        return { patient_found: true, created: false, alert_id: active.alert_id }
      }

      const latestReading =
        data.readings
          .filter((r) => r.patient_id === patientId)
          .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at) || b.reading_id - a.reading_id)[0] ?? null

      const row: AlertRow = {
        alert_id: data.counters.alert++,
        patient_id: patientId,
        reading_id: latestReading?.reading_id ?? null,
        alert_type: "ai_anomaly",
        severity,
        message: `AI anomaly check flagged this patient's data (${analysis.flagged_by.join(" and ")}).`,
        details: {
          flagged_by: analysis.flagged_by,
          isolation_forest: analysis.models.isolation_forest,
          autoencoder: analysis.models.autoencoder,
          features_used: analysis.features_used.map((field) => ({
            name: field.name,
            value: field.value,
            source: field.source_label,
          })),
        },
        acknowledged: false,
        created_at: nowIso(),
      }
      data.alerts.push(row)
      return { patient_found: true, created: true, alert_id: row.alert_id }
    })

    if (!outcome.patient_found) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 })
    }

    return NextResponse.json({
      analysis,
      alert_created: outcome.created,
      alert_id: outcome.alert_id,
      message: outcome.created
        ? "AI anomaly alert created."
        : "An AI anomaly alert is already active for this patient.",
    })
  } catch (error) {
    console.error("Error flagging patient from AI analysis:", error)
    return NextResponse.json(
      {
        error:
          "AI analysis failed. Run models/train_kemu_models.py to create models/kemu/model_export.json.",
      },
      { status: 500 },
    )
  }
}

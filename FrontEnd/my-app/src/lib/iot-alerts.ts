// Rule checks that run on every IoT reading.
// These replace the old static-data models for live monitoring.

export type AlertSeverity = "low" | "medium" | "high"

export interface IngestReading {
  patient_id: number
  device_id: string
  heart_rate_bpm: number | null
  rr_interval_ms: number | null
  spo2: number | null
  pulse_rate_bpm: number | null
  perfusion_index: number | null
  rhythm_class: string | null
  arrhythmia_detected?: boolean | null
  signal_quality_index: number | null
  leads_off: boolean
  finger_detected: boolean
}

export interface RuleAlert {
  alert_type: string
  severity: AlertSeverity
  message: string
  details: Record<string, unknown>
}

const NORMAL_RHYTHMS = ["normal sinus rhythm", "normal", "nsr", "sinus rhythm"]

// Rhythm classes that are not arrhythmias. LEADS_DETACHED has its own alert.
const NON_ARRHYTHMIA_CLASSES = ["leads detached", "acquiring ecg signal"]

function rhythmKey(rhythmClass: string): string {
  return rhythmClass.trim().toLowerCase().replace(/_/g, " ")
}

export function isNormalRhythm(rhythmClass: string | null): boolean {
  if (!rhythmClass) return true
  return NORMAL_RHYTHMS.includes(rhythmKey(rhythmClass))
}

export function assessReading(r: IngestReading): RuleAlert[] {
  const alerts: RuleAlert[] = []

  // Chest electrodes detached: always an urgent alert.
  if (r.leads_off) {
    alerts.push({
      alert_type: "leads_off",
      severity: "high",
      message: "Chest electrodes are detached (leads off).",
      details: { leads_off: true },
    })
  }

  // ECG signal quality is too low to trust the rhythm class.
  if (r.signal_quality_index !== null && r.signal_quality_index < 60) {
    alerts.push({
      alert_type: "low_signal_quality",
      severity: "medium",
      message: `Low ECG signal quality (SQI ${r.signal_quality_index}%).`,
      details: { signal_quality_index: r.signal_quality_index },
    })
  }

  // Heart rate limits (adult resting limits).
  if (r.heart_rate_bpm !== null) {
    if (r.heart_rate_bpm > 150) {
      alerts.push({
        alert_type: "heart_rate_high",
        severity: "high",
        message: `Heart rate is very high (${r.heart_rate_bpm} bpm).`,
        details: { heart_rate_bpm: r.heart_rate_bpm },
      })
    } else if (r.heart_rate_bpm > 120) {
      alerts.push({
        alert_type: "heart_rate_high",
        severity: "medium",
        message: `Heart rate is high (${r.heart_rate_bpm} bpm).`,
        details: { heart_rate_bpm: r.heart_rate_bpm },
      })
    } else if (r.heart_rate_bpm < 40) {
      alerts.push({
        alert_type: "heart_rate_low",
        severity: "high",
        message: `Heart rate is very low (${r.heart_rate_bpm} bpm).`,
        details: { heart_rate_bpm: r.heart_rate_bpm },
      })
    } else if (r.heart_rate_bpm < 50) {
      alerts.push({
        alert_type: "heart_rate_low",
        severity: "medium",
        message: `Heart rate is low (${r.heart_rate_bpm} bpm).`,
        details: { heart_rate_bpm: r.heart_rate_bpm },
      })
    }
  }

  // R-R interval limits in milliseconds.
  if (r.rr_interval_ms !== null) {
    if (r.rr_interval_ms > 1500) {
      alerts.push({
        alert_type: "rr_interval_long",
        severity: "high",
        message: `Long R-R interval (${r.rr_interval_ms} ms). Possible missed beat or pause.`,
        details: { rr_interval_ms: r.rr_interval_ms },
      })
    } else if (r.rr_interval_ms > 1200) {
      alerts.push({
        alert_type: "rr_interval_long",
        severity: "medium",
        message: `R-R interval is long (${r.rr_interval_ms} ms).`,
        details: { rr_interval_ms: r.rr_interval_ms },
      })
    } else if (r.rr_interval_ms > 0 && r.rr_interval_ms < 300) {
      alerts.push({
        alert_type: "rr_interval_short",
        severity: "high",
        message: `Short R-R interval (${r.rr_interval_ms} ms).`,
        details: { rr_interval_ms: r.rr_interval_ms },
      })
    }
  }

  // Cardiac rhythm classification from the device or the clinical analysis.
  const rhythmLabel = r.rhythm_class ? r.rhythm_class.replace(/_/g, " ") : ""
  if (
    r.rhythm_class &&
    !isNormalRhythm(r.rhythm_class) &&
    !NON_ARRHYTHMIA_CLASSES.includes(rhythmKey(r.rhythm_class)) &&
    (r.arrhythmia_detected ?? true)
  ) {
    const lowQuality = r.signal_quality_index !== null && r.signal_quality_index < 60
    alerts.push({
      alert_type: "arrhythmia",
      severity: lowQuality ? "low" : "medium",
      message: lowQuality
        ? `Rhythm reported as "${rhythmLabel}" with low signal quality. Check electrodes.`
        : `Cardiac rhythm classified as "${rhythmLabel}".`,
      details: {
        rhythm_class: r.rhythm_class,
        arrhythmia_detected: r.arrhythmia_detected ?? null,
        signal_quality_index: r.signal_quality_index,
      },
    })
  }

  // Pulse oximeter checks (only when a finger is detected).
  if (!r.finger_detected) {
    alerts.push({
      alert_type: "finger_not_detected",
      severity: "low",
      message: "SpO2 finger sensor does not detect a finger.",
      details: { finger_detected: false },
    })
  } else {
    if (r.spo2 !== null) {
      if (r.spo2 < 90) {
        alerts.push({
          alert_type: "spo2_low",
          severity: "high",
          message: `Blood oxygen saturation is very low (SpO2 ${r.spo2}%).`,
          details: { spo2: r.spo2 },
        })
      } else if (r.spo2 < 94) {
        alerts.push({
          alert_type: "spo2_low",
          severity: "medium",
          message: `Blood oxygen saturation is low (SpO2 ${r.spo2}%).`,
          details: { spo2: r.spo2 },
        })
      }
    }

    if (r.perfusion_index !== null && r.perfusion_index < 0.5) {
      alerts.push({
        alert_type: "perfusion_low",
        severity: "low",
        message: `Low perfusion index (PI ${r.perfusion_index}%).`,
        details: { perfusion_index: r.perfusion_index },
      })
    }
  }

  return alerts
}

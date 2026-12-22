export function severityVariant(severity: string): "destructive" | "default" | "secondary" | "outline" {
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

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleString()
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleTimeString()
}

export function formatNumber(value: number | string | null | undefined, digits = 1, suffix = ""): string {
  if (value === null || value === undefined || value === "") return "—"
  const n = Number(value)
  if (!Number.isFinite(n)) return "—"
  return `${n.toFixed(digits)}${suffix}`
}

export function formatTimeMs(value: string | Date | null | undefined): string {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
  })
}

const RHYTHM_LABELS: Record<string, string> = {
  NORMAL_SINUS_RHYTHM: "Normal sinus rhythm",
  SINUS_BRADYCARDIA: "Sinus bradycardia",
  SINUS_TACHYCARDIA: "Sinus tachycardia",
  LEADS_DETACHED: "Leads detached",
  ACQUIRING_ECG_SIGNAL: "Acquiring ECG signal",
  ARRHYTHMIA: "Arrhythmia",
}

const SPO2_STATUS_LABELS: Record<string, string> = {
  NORMAL_OXYGENATION: "Normal oxygenation",
  MILD_HYPOXEMIA: "Mild hypoxemia",
  HYPOXIA_ALERT: "Hypoxia alert",
  AWAITING_FINGER_CONTACT: "Awaiting finger contact",
  MAX30102_I2C_DISCONNECTED: "SpO2 sensor offline",
}

export function formatRhythmClass(value: string | null | undefined): string {
  if (!value) return "—"
  const key = value.trim().toUpperCase().replace(/\s+/g, "_")
  if (RHYTHM_LABELS[key]) return RHYTHM_LABELS[key]
  if (RHYTHM_LABELS[value.trim().toUpperCase()]) return RHYTHM_LABELS[value.trim().toUpperCase()]
  return value.replace(/_/g, " ")
}

export function formatSpo2Status(value: string | null | undefined): string {
  if (!value) return "—"
  const key = value.trim().toUpperCase().replace(/\s+/g, "_")
  if (SPO2_STATUS_LABELS[key]) return SPO2_STATUS_LABELS[key]
  return value.replace(/_/g, " ")
}

export function formatTaskType(value: string | null | undefined): string {
  if (!value) return "—"
  return value.replace(/_/g, " ")
}

export function formatEcgUnit(unit: string | null | undefined): string {
  if (!unit) return "mV"
  if (unit.trim().toLowerCase() === "adc") return "12-bit ADC"
  return unit
}

export function formatRecordType(value: string | null | undefined): string {
  if (!value) return "Record"
  const text = value.replace(/_/g, " ").trim()
  if (!text) return "Record"
  return text.charAt(0).toUpperCase() + text.slice(1)
}

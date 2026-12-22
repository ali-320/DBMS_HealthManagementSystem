// Clinical analysis for vitals from the ESP32-S3 edge monitor.
// The rules match the tracker gateway (core/fog_runtime.py) so the doctor
// dashboard shows the same rhythm and SpO2 classification.

export interface VitalsInput {
  ecgBpm: number | null
  rrMs: number | null
  leadsOff: boolean
  ecgWave: number[]
  spo2SensorOnline: boolean
  fingerDetected: boolean
  pulseBpm: number | null
  spo2: number | null
  perfusionIndex: number | null
}

export interface VitalsAnalysis {
  heartRateFusedBpm: number | null
  rhythmClass: string
  arrhythmiaDetected: boolean
  spo2Status: string
  // 0 to 100 percent, same scale the doctor UI uses.
  signalQualityIndex: number
  hrPulseDeltaBpm: number
}

function num(value: number | null): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function analyzeVitals(input: VitalsInput): VitalsAnalysis {
  const ecgBpm = num(input.ecgBpm)
  const pulseBpm = num(input.pulseBpm)
  const spo2 = num(input.spo2)
  const piPct = num(input.perfusionIndex)

  // ECG rhythm classification.
  let rhythmClass: string
  let arrhythmiaDetected = false
  if (input.leadsOff) {
    rhythmClass = "LEADS_DETACHED"
  } else if (ecgBpm <= 1) {
    rhythmClass = "ACQUIRING_ECG_SIGNAL"
  } else if (ecgBpm < 60) {
    rhythmClass = "SINUS_BRADYCARDIA"
    arrhythmiaDetected = ecgBpm < 50
  } else if (ecgBpm > 100) {
    rhythmClass = "SINUS_TACHYCARDIA"
    arrhythmiaDetected = ecgBpm > 120
  } else {
    rhythmClass = "NORMAL_SINUS_RHYTHM"
  }

  // SpO2 classification.
  let spo2Status: string
  if (!input.spo2SensorOnline) {
    spo2Status = "MAX30102_I2C_DISCONNECTED"
  } else if (!input.fingerDetected || spo2 <= 1) {
    spo2Status = "AWAITING_FINGER_CONTACT"
  } else if (spo2 >= 95) {
    spo2Status = "NORMAL_OXYGENATION"
  } else if (spo2 >= 90) {
    spo2Status = "MILD_HYPOXEMIA"
  } else {
    spo2Status = "HYPOXIA_ALERT"
  }

  // Signal quality index (0..1 in the tracker, sent as 0..100 here).
  let sqi = 0.25
  if (!input.leadsOff && input.ecgWave.length >= 8) {
    const p2p = Math.max(...input.ecgWave) - Math.min(...input.ecgWave)
    if (p2p > 80) sqi += 0.4
  }
  if (input.fingerDetected && piPct > 0.2) sqi += 0.35
  const signalQualityIndex = Math.round(Math.min(0.99, sqi) * 100)

  // Fused heart rate across ECG and PPG.
  let heartRateFusedBpm: number | null = null
  let hrPulseDeltaBpm = 0
  if (!input.leadsOff && ecgBpm > 0 && input.fingerDetected && pulseBpm > 0) {
    heartRateFusedBpm = round(0.6 * ecgBpm + 0.4 * pulseBpm, 1)
    hrPulseDeltaBpm = round(Math.abs(ecgBpm - pulseBpm), 1)
  } else if (!input.leadsOff && ecgBpm > 0) {
    heartRateFusedBpm = round(ecgBpm, 1)
  } else if (input.fingerDetected && pulseBpm > 0) {
    heartRateFusedBpm = round(pulseBpm, 1)
  }

  return {
    heartRateFusedBpm,
    rhythmClass,
    arrhythmiaDetected,
    spo2Status,
    signalQualityIndex,
    hrPulseDeltaBpm,
  }
}

// Server-side inference for the KEMU heart-failure models.
// The Next.js app reads models/kemu/model_export.json, so no Python process
// is needed at runtime. Run `models/train_kemu_models.py` after retraining.

import { readFile } from "fs/promises"
import path from "path"

export interface ExportedIsolationTree {
  feature: number[]
  threshold: number[]
  left: number[]
  right: number[]
  leaf_term: number[]
}

export interface ExportedLayer {
  weights: number[][]
  bias: number[]
}

export interface ExportedKemuModel {
  format: string
  feature_names: string[]
  preprocessing: {
    median: number[]
    mean: number[]
    scale: number[]
  }
  isolation_forest: {
    n_estimators: number
    max_samples: number
    average_path_length_max_samples: number
    threshold: number
    trees: ExportedIsolationTree[]
  }
  autoencoder: {
    hidden_layers: number[]
    activation: string
    output_activation: string
    layers: ExportedLayer[]
    threshold: number
  }
}

export interface KemuFeatureScore {
  isolation_forest: {
    raw_score: number
    threshold: number
    flagged: boolean
  }
  autoencoder: {
    reconstruction_error: number
    threshold: number
    flagged: boolean
  }
}

type ModelGlobal = typeof globalThis & {
  __pmsKemuModel?: Promise<ExportedKemuModel>
}

function modelFileCandidates(): string[] {
  const candidates = [
    process.env.PMS_KEMU_MODEL_PATH,
    path.resolve(process.cwd(), "..", "..", "models", "kemu", "model_export.json"),
    path.resolve(process.cwd(), "models", "kemu", "model_export.json"),
  ]
  return candidates.filter((value): value is string => Boolean(value))
}

async function readModelFile(): Promise<ExportedKemuModel> {
  let lastError: unknown = null
  for (const candidate of modelFileCandidates()) {
    try {
      const parsed: unknown = JSON.parse(await readFile(candidate, "utf8"))
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Model export is not a JSON object")
      }
      const model = parsed as ExportedKemuModel
      if (
        model.format !== "pms-kemu-models-v1" ||
        !Array.isArray(model.feature_names) ||
        !model.preprocessing ||
        !model.isolation_forest ||
        !model.autoencoder
      ) {
        throw new Error("Unsupported KEMU model export format")
      }
      return model
    } catch (error) {
      lastError = error
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") break
    }
  }
  const detail = lastError instanceof Error ? lastError.message : "file not found"
  throw new Error(
    `Cannot load models/kemu/model_export.json (${detail}). Run models/train_kemu_models.py to create it.`,
  )
}

export async function loadKemuModel(): Promise<ExportedKemuModel> {
  const holder = globalThis as ModelGlobal
  if (!holder.__pmsKemuModel) {
    holder.__pmsKemuModel = readModelFile().catch((error: unknown) => {
      holder.__pmsKemuModel = undefined
      throw error
    })
  }
  return holder.__pmsKemuModel
}

function preprocess(model: ExportedKemuModel, values: Record<string, number | null>): number[] {
  const { median, mean, scale } = model.preprocessing
  return model.feature_names.map((name, index) => {
    const raw = values[name]
    const value = raw !== null && raw !== undefined && Number.isFinite(raw) ? raw : median[index]
    const sd = scale[index] !== 0 ? scale[index] : 1
    return (value - mean[index]) / sd
  })
}

function isolationForestScore(model: ExportedKemuModel, x: number[]): number {
  const forest = model.isolation_forest
  let depthSum = 0
  for (const tree of forest.trees) {
    let node = 0
    while (tree.left[node] !== -1) {
      const feature = tree.feature[node]
      node = x[feature] <= tree.threshold[node] ? tree.left[node] : tree.right[node]
    }
    depthSum += tree.leaf_term[node]
  }
  const averageDepth = depthSum / forest.n_estimators
  const denominator = forest.average_path_length_max_samples
  if (denominator === 0) return 1
  return 2 ** (-averageDepth / denominator)
}

function autoencoderError(model: ExportedKemuModel, x: number[]): number {
  let activation = x.slice()
  const layers = model.autoencoder.layers
  for (let layerIndex = 0; layerIndex < layers.length; layerIndex += 1) {
    const layer = layers[layerIndex]
    const output = new Array<number>(layer.bias.length)
    for (let j = 0; j < output.length; j += 1) output[j] = layer.bias[j]
    for (let i = 0; i < activation.length; i += 1) {
      const value = activation[i]
      const weights = layer.weights[i]
      for (let j = 0; j < output.length; j += 1) output[j] += value * weights[j]
    }
    if (layerIndex < layers.length - 1) {
      for (let j = 0; j < output.length; j += 1) {
        if (output[j] < 0) output[j] = 0
      }
    }
    activation = output
  }
  let sum = 0
  for (let i = 0; i < x.length; i += 1) {
    const diff = x[i] - activation[i]
    sum += diff * diff
  }
  return sum / x.length
}

// values: feature name -> numeric value or null. Missing values are filled
// with the training medians before scaling.
export function scoreKemuFeatures(
  model: ExportedKemuModel,
  values: Record<string, number | null>,
): KemuFeatureScore {
  const x = preprocess(model, values)
  const rawScore = isolationForestScore(model, x)
  const isoThreshold = model.isolation_forest.threshold
  const reconstructionError = autoencoderError(model, x)
  const aeThreshold = model.autoencoder.threshold
  return {
    isolation_forest: {
      raw_score: rawScore,
      threshold: isoThreshold,
      flagged: rawScore > isoThreshold,
    },
    autoencoder: {
      reconstruction_error: reconstructionError,
      threshold: aeThreshold,
      flagged: reconstructionError > aeThreshold,
    },
  }
}

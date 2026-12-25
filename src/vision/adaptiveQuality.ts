import type { DeviceTier } from "./capabilityProbe";

export type QualityLevel = "high" | "standard" | "reduced" | "minimal";

export interface QualityProfile {
  level: QualityLevel;
  label: string;
  captureWidth: number;
  captureHeight: number;
  /** Upper bound for inference scheduling on the main thread. */
  maxInferenceHz: number;
  /** Run the Pose model on every Nth inference tick. */
  poseEveryN: number;
}

export const QUALITY_LEVELS: readonly QualityLevel[] = ["high", "standard", "reduced", "minimal"];

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  high: {
    level: "high",
    label: "High",
    captureWidth: 1280,
    captureHeight: 720,
    maxInferenceHz: 60,
    poseEveryN: 2,
  },
  standard: {
    level: "standard",
    label: "Standard",
    captureWidth: 640,
    captureHeight: 480,
    maxInferenceHz: 60,
    poseEveryN: 2,
  },
  reduced: {
    level: "reduced",
    label: "Reduced",
    captureWidth: 640,
    captureHeight: 480,
    maxInferenceHz: 30,
    poseEveryN: 3,
  },
  minimal: {
    level: "minimal",
    label: "Minimal",
    captureWidth: 480,
    captureHeight: 360,
    maxInferenceHz: 20,
    poseEveryN: 4,
  },
};

/** Starting quality for a device tier before any measurements. */
export function initialQualityForTier(tier: DeviceTier): QualityLevel {
  if (tier === "high") return "high";
  if (tier === "mid") return "standard";
  return "reduced";
}

export function lowerQuality(level: QualityLevel): QualityLevel | null {
  const index = QUALITY_LEVELS.indexOf(level);
  if (index < 0 || index >= QUALITY_LEVELS.length - 1) return null;
  return QUALITY_LEVELS[index + 1];
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export interface AdaptiveQualityOptions {
  /** Rolling median inference time above this value is "slow" (ms). */
  thresholdMs?: number;
  /** Samples per measurement window. */
  windowSize?: number;
  /** Consecutive slow windows required before stepping down. */
  slowWindowsRequired?: number;
}

export interface AdaptiveQualityUpdate {
  level: QualityLevel;
  changed: boolean;
  medianMs: number;
}

/**
 * Adaptive quality controller (docs/PERFORMANCE_STRATEGY.md §6).
 * Tracks a rolling window of inference times. When the window median stays
 * above the threshold for several consecutive windows, quality steps down:
 * lower capture resolution, a lower inference rate cap, and slower Pose cadence.
 */
export class AdaptiveQualityController {
  private level: QualityLevel;
  private readonly thresholdMs: number;
  private readonly windowSize: number;
  private readonly slowWindowsRequired: number;
  private samples: number[] = [];
  private slowWindows = 0;
  private lastMedianMs = 0;

  constructor(initialLevel: QualityLevel = "standard", options: AdaptiveQualityOptions = {}) {
    this.level = initialLevel;
    this.thresholdMs = options.thresholdMs ?? 65;
    this.windowSize = Math.max(1, options.windowSize ?? 30);
    this.slowWindowsRequired = Math.max(1, options.slowWindowsRequired ?? 2);
  }

  get currentLevel(): QualityLevel {
    return this.level;
  }

  get currentMedianMs(): number {
    return this.lastMedianMs;
  }

  reset(level?: QualityLevel): void {
    if (level) this.level = level;
    this.samples = [];
    this.slowWindows = 0;
    this.lastMedianMs = 0;
  }

  push(inferMs: number): AdaptiveQualityUpdate {
    if (!Number.isFinite(inferMs) || inferMs < 0) {
      return { level: this.level, changed: false, medianMs: this.lastMedianMs };
    }
    this.samples.push(inferMs);
    if (this.samples.length < this.windowSize) {
      return { level: this.level, changed: false, medianMs: this.lastMedianMs };
    }
    const windowMedian = median(this.samples);
    this.samples = [];
    this.lastMedianMs = windowMedian;
    if (windowMedian > this.thresholdMs) this.slowWindows += 1;
    else this.slowWindows = 0;

    if (this.slowWindows >= this.slowWindowsRequired && windowMedian > this.thresholdMs) {
      const next = lowerQuality(this.level);
      this.slowWindows = 0;
      if (next) {
        this.level = next;
        return { level: this.level, changed: true, medianMs: windowMedian };
      }
    }
    return { level: this.level, changed: false, medianMs: windowMedian };
  }
}

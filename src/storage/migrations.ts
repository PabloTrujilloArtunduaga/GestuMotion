import { DEFAULT_PREFERENCES, SCHEMA_VERSION } from "./types";
import type {
  GestureDefinition,
  GestureSample,
  Preferences,
  StoredMapping,
} from "./types";
import { isGestureId, HAND_POSES } from "../gesture/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Upgrades a persisted definition to the current schema, or drops it if corrupt. */
export function migrateGestureDefinition(raw: unknown): GestureDefinition | null {
  if (!isRecord(raw)) return null;
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0;
  if (version > SCHEMA_VERSION) return null;
  if (typeof raw.id !== "string" || raw.id.length === 0) return null;
  if (typeof raw.name !== "string" || raw.name.trim().length === 0) return null;
  const thresholds = isRecord(raw.thresholds) ? raw.thresholds : {};
  const enter = isFiniteNumber(thresholds.enter) ? clamp(thresholds.enter, 0.05, 0.99) : 0.65;
  const exit = isFiniteNumber(thresholds.exit) ? clamp(thresholds.exit, 0.01, enter) : Math.min(0.45, enter - 0.05);
  const cooldownMs = isFiniteNumber(thresholds.cooldownMs) ? clamp(thresholds.cooldownMs, 0, 5000) : 150;
  const baseGesture =
    typeof raw.baseGesture === "string" && (HAND_POSES as readonly string[]).includes(raw.baseGesture)
      ? raw.baseGesture
      : "pinch";
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: raw.id,
    name: raw.name.trim().slice(0, 60),
    modality: "hand",
    baseGesture,
    thresholds: { enter, exit, cooldownMs },
    createdAt: isFiniteNumber(raw.createdAt) ? raw.createdAt : now,
    updatedAt: isFiniteNumber(raw.updatedAt) ? raw.updatedAt : now,
  };
}

/** Landmark arrays are stored as Float32Array in IndexedDB; JSON exports use plain arrays. */
function toLandmarkArray(value: unknown): Float32Array | null {
  if (value instanceof Float32Array) return value;
  if (Array.isArray(value) && value.every((n) => isFiniteNumber(n))) {
    return new Float32Array(value);
  }
  return null;
}

export function migrateGestureSample(raw: unknown): GestureSample | null {
  if (!isRecord(raw)) return null;
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0;
  if (version > SCHEMA_VERSION) return null;
  if (typeof raw.id !== "string" || raw.id.length === 0) return null;
  if (typeof raw.gestureId !== "string" || raw.gestureId.length === 0) return null;
  if (!Array.isArray(raw.normalizedLandmarks)) return null;
  const frames: Float32Array[] = [];
  for (const entry of raw.normalizedLandmarks.slice(0, 400)) {
    const arr = toLandmarkArray(entry);
    if (arr && arr.length === 63) frames.push(arr);
  }
  if (frames.length === 0) return null;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: raw.id,
    gestureId: raw.gestureId,
    modality: "hand",
    normalizedLandmarks: frames,
    durationMs: isFiniteNumber(raw.durationMs) ? Math.max(0, raw.durationMs) : 0,
    createdAt: isFiniteNumber(raw.createdAt) ? raw.createdAt : Date.now(),
  };
}

const MODALITIES = ["hand", "face", "pose", "system"] as const;

export function migrateStoredMapping(raw: unknown): StoredMapping | null {
  if (!isRecord(raw)) return null;
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0;
  if (version > SCHEMA_VERSION) return null;
  if (typeof raw.id !== "string" || raw.id.length === 0) return null;
  if (typeof raw.gestureId !== "string" || raw.gestureId.length === 0) return null;
  if (typeof raw.actionId !== "string" || raw.actionId.length === 0) return null;
  const modality = typeof raw.modality === "string" && (MODALITIES as readonly string[]).includes(raw.modality)
    ? (raw.modality as StoredMapping["modality"])
    : "hand";
  if (!isGestureId(raw.gestureId)) return null;
  const scope = typeof raw.scope === "string" && raw.scope.length > 0 ? raw.scope : "*";
  return {
    schemaVersion: SCHEMA_VERSION,
    id: raw.id,
    scope,
    modality,
    gestureId: raw.gestureId,
    actionId: raw.actionId,
    enabled: raw.enabled !== false,
  };
}

/** Validates and upgrades preferences; unknown or corrupt fields fall back to defaults. */
export function migratePreferences(raw: unknown): Preferences {
  if (!isRecord(raw)) return { ...DEFAULT_PREFERENCES, modalities: { ...DEFAULT_PREFERENCES.modalities } };
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0;
  if (version > SCHEMA_VERSION) {
    return { ...DEFAULT_PREFERENCES, modalities: { ...DEFAULT_PREFERENCES.modalities } };
  }
  const rawModalities = isRecord(raw.modalities) ? raw.modalities : {};
  const minCutoff = isFiniteNumber(raw.smoothingMinCutoff)
    ? clamp(raw.smoothingMinCutoff, 0.4, 4)
    : DEFAULT_PREFERENCES.smoothingMinCutoff;
  const beta = isFiniteNumber(raw.smoothingBeta)
    ? clamp(raw.smoothingBeta, 0, 0.1)
    : DEFAULT_PREFERENCES.smoothingBeta;
  return {
    mirror: typeof raw.mirror === "boolean" ? raw.mirror : DEFAULT_PREFERENCES.mirror,
    previewVisible:
      typeof raw.previewVisible === "boolean" ? raw.previewVisible : DEFAULT_PREFERENCES.previewVisible,
    skeletonVisible:
      typeof raw.skeletonVisible === "boolean"
        ? raw.skeletonVisible
        : DEFAULT_PREFERENCES.skeletonVisible,
    smoothingMinCutoff: minCutoff,
    smoothingBeta: beta,
    reducedMotion:
      typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : DEFAULT_PREFERENCES.reducedMotion,
    selectedDeviceId: typeof raw.selectedDeviceId === "string" ? raw.selectedDeviceId : "",
    modalities: {
      face: typeof rawModalities.face === "boolean" ? rawModalities.face : false,
      pose: typeof rawModalities.pose === "boolean" ? rawModalities.pose : false,
    },
    accessibilityMode:
      typeof raw.accessibilityMode === "boolean"
        ? raw.accessibilityMode
        : DEFAULT_PREFERENCES.accessibilityMode,
    dwellMs: isFiniteNumber(raw.dwellMs)
      ? clamp(Math.round(raw.dwellMs), 200, 2000)
      : DEFAULT_PREFERENCES.dwellMs,
    headNavigation:
      typeof raw.headNavigation === "boolean"
        ? raw.headNavigation
        : DEFAULT_PREFERENCES.headNavigation,
    offlineCache:
      typeof raw.offlineCache === "boolean"
        ? raw.offlineCache
        : DEFAULT_PREFERENCES.offlineCache,
  };
}

import type { Modality } from "../interaction/events";

/** Current schema version for every persisted record. */
export const SCHEMA_VERSION = 1;

export const DB_NAME = "gestumotion-db";
export const DB_VERSION = 1;
export const PREFS_KEY = "gestumotion:prefs:v1";

export const STORE_NAMES = [
  "gestureDefinitions",
  "gestureSamples",
  "actionMappings",
  "canvasSnapshots",
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

export interface GestureThresholds {
  enter: number;
  exit: number;
  cooldownMs: number;
}

/** A simple rule-based gesture definition over one built-in hand gesture score. */
export interface GestureDefinition {
  schemaVersion: number;
  id: string;
  name: string;
  modality: "hand";
  baseGesture: string;
  thresholds: GestureThresholds;
  createdAt: number;
  updatedAt: number;
}

/** Landmark-only recording. Never stores video frames or images. */
export interface GestureSample {
  schemaVersion: number;
  id: string;
  gestureId: string;
  modality: "hand";
  /** Each entry holds 21 normalized [x, y, z] triples (63 numbers). */
  normalizedLandmarks: Float32Array[];
  durationMs: number;
  createdAt: number;
}

export interface StoredMapping {
  schemaVersion: number;
  id: string;
  /** Experience id, or "*" for every experience. */
  scope: string;
  modality: Modality;
  gestureId: string;
  actionId: string;
  enabled: boolean;
}

/** Metadata stub for the optional Air Canvas snapshot store (Phase 5 schema). */
export interface CanvasSnapshot {
  schemaVersion: number;
  id: string;
  title: string;
  pngBlob?: Blob;
  strokeMetaJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface Preferences {
  mirror: boolean;
  previewVisible: boolean;
  skeletonVisible: boolean;
  smoothingMinCutoff: number;
  smoothingBeta: number;
  reducedMotion: boolean;
  selectedDeviceId: string;
  modalities: { face: boolean; pose: boolean };
  /** Accessibility Mode: enlarged targets, strong focus rings, dwell navigation. */
  accessibilityMode: boolean;
  /** Dwell activation delay in ms (200–2000). */
  dwellMs: number;
  /** Head and hand cursor navigation with dwell activation (needs Accessibility Mode). */
  headNavigation: boolean;
  /** Optional Service Worker cache for offline launch (app shell + self-hosted assets). */
  offlineCache: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  mirror: true,
  previewVisible: true,
  skeletonVisible: true,
  smoothingMinCutoff: 1.2,
  smoothingBeta: 0.03,
  reducedMotion: false,
  selectedDeviceId: "",
  modalities: { face: false, pose: false },
  accessibilityMode: false,
  dwellMs: 800,
  headNavigation: false,
  offlineCache: false,
};

/** Portable JSON export. Recordings (samples) are not included. */
export interface ConfigBundle {
  schemaVersion: number;
  exportedAt: string;
  preferences: Preferences;
  gestureDefinitions: GestureDefinition[];
  actionMappings: StoredMapping[];
}

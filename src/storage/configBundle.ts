import { ActionMapper } from "../interaction/actionMapper";
import type { ActionMapping } from "../interaction/actionMapper";
import { ALL_GESTURES, HAND_POSES } from "../gesture/types";
import {
  migrateGestureDefinition,
  migratePreferences,
  migrateStoredMapping,
} from "./migrations";
import { SCHEMA_VERSION } from "./types";
import type {
  ConfigBundle,
  GestureDefinition,
  Preferences,
  StoredMapping,
} from "./types";

export function toActionMapping(mapping: StoredMapping): ActionMapping {
  return {
    id: mapping.id,
    modality: mapping.modality,
    gestureId: mapping.gestureId,
    actionId: mapping.actionId,
    experienceScope: mapping.scope,
    enabled: mapping.enabled,
  };
}

export function fromActionMapping(mapping: ActionMapping): StoredMapping {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: mapping.id,
    scope: mapping.experienceScope,
    modality: mapping.modality,
    gestureId: mapping.gestureId,
    actionId: mapping.actionId,
    enabled: mapping.enabled,
  };
}

export function buildConfigBundle(
  preferences: Preferences,
  definitions: readonly GestureDefinition[],
  mappings: readonly StoredMapping[],
): ConfigBundle {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    preferences: {
      ...preferences,
      modalities: { ...preferences.modalities },
    },
    gestureDefinitions: definitions.map((d) => ({ ...d, thresholds: { ...d.thresholds } })),
    actionMappings: mappings.map((m) => ({ ...m })),
  };
}

export type BundleParseResult =
  | { ok: true; bundle: ConfigBundle }
  | { ok: false; error: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validatePreferencesStrict(raw: unknown): Preferences | string {
  if (!isObject(raw)) return "Preferences are missing or not an object.";
  const bools = ["mirror", "previewVisible", "skeletonVisible", "reducedMotion"] as const;
  for (const key of bools) {
    if (typeof raw[key] !== "boolean") return `Preference "${key}" must be true or false.`;
  }
  if (typeof raw.smoothingMinCutoff !== "number" || !Number.isFinite(raw.smoothingMinCutoff)) {
    return "Preference \"smoothingMinCutoff\" must be a number.";
  }
  if (typeof raw.smoothingBeta !== "number" || !Number.isFinite(raw.smoothingBeta)) {
    return "Preference \"smoothingBeta\" must be a number.";
  }
  if (typeof raw.selectedDeviceId !== "string") return "Preference \"selectedDeviceId\" must be a string.";
  if (!isObject(raw.modalities) || typeof raw.modalities.face !== "boolean" || typeof raw.modalities.pose !== "boolean") {
    return "Preference \"modalities\" is invalid.";
  }
  if (raw.accessibilityMode !== undefined && typeof raw.accessibilityMode !== "boolean") {
    return "Preference \"accessibilityMode\" must be true or false.";
  }
  if (raw.headNavigation !== undefined && typeof raw.headNavigation !== "boolean") {
    return "Preference \"headNavigation\" must be true or false.";
  }
  if (raw.offlineCache !== undefined && typeof raw.offlineCache !== "boolean") {
    return "Preference \"offlineCache\" must be true or false.";
  }
  if (
    raw.dwellMs !== undefined &&
    (typeof raw.dwellMs !== "number" || !Number.isFinite(raw.dwellMs))
  ) {
    return "Preference \"dwellMs\" must be a number.";
  }
  return migratePreferences({ ...raw, schemaVersion: SCHEMA_VERSION });
}

/** Strict validation of an imported configuration JSON string before any write. */
export function parseConfigBundle(jsonText: string): BundleParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: "The file is not valid JSON." };
  }
  if (!isObject(parsed)) return { ok: false, error: "The file is not a configuration bundle." };
  if (typeof parsed.schemaVersion !== "number" || parsed.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: "The configuration version is not supported." };
  }
  const preferences = validatePreferencesStrict(parsed.preferences);
  if (typeof preferences === "string") return { ok: false, error: preferences };

  if (!Array.isArray(parsed.gestureDefinitions)) {
    return { ok: false, error: "Gesture definitions must be a list." };
  }
  const definitions: GestureDefinition[] = [];
  for (const raw of parsed.gestureDefinitions) {
    if (!isObject(raw) || typeof raw.name !== "string" || raw.name.trim().length === 0) {
      return { ok: false, error: "A gesture definition is missing a name." };
    }
    if (typeof raw.baseGesture !== "string" || !(HAND_POSES as readonly string[]).includes(raw.baseGesture)) {
      return { ok: false, error: `Gesture definition "${raw.name}" has an unknown base gesture.` };
    }
    if (!isObject(raw.thresholds)) {
      return { ok: false, error: `Gesture definition "${raw.name}" has invalid thresholds.` };
    }
    const migrated = migrateGestureDefinition(raw);
    if (!migrated) return { ok: false, error: "A gesture definition is invalid." };
    definitions.push(migrated);
  }

  if (!Array.isArray(parsed.actionMappings)) {
    return { ok: false, error: "Action mappings must be a list." };
  }
  const mappings: StoredMapping[] = [];
  for (const raw of parsed.actionMappings) {
    if (!isObject(raw) || typeof raw.gestureId !== "string" || !(ALL_GESTURES as readonly string[]).includes(raw.gestureId)) {
      return { ok: false, error: "An action mapping uses an unknown gesture." };
    }
    if (typeof raw.actionId !== "string" || raw.actionId.length === 0) {
      return { ok: false, error: "An action mapping is missing an action id." };
    }
    const migrated = migrateStoredMapping(raw);
    if (!migrated) return { ok: false, error: "An action mapping is invalid." };
    mappings.push(migrated);
  }
  const conflicts = new ActionMapper().validate(mappings.map(toActionMapping));
  if (conflicts.length > 0) {
    return { ok: false, error: "The file contains conflicting mappings. Resolve them before import." };
  }

  return {
    ok: true,
    bundle: buildConfigBundle(preferences, definitions, mappings),
  };
}

/** Triggers a local JSON file download. */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

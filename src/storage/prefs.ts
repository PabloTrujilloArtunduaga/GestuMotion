import { migratePreferences } from "./migrations";
import { DEFAULT_PREFERENCES, PREFS_KEY, SCHEMA_VERSION } from "./types";
import type { Preferences } from "./types";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PreferencesLoadResult {
  preferences: Preferences;
  /** False when localStorage was unavailable or corrupt (defaults are used). */
  persisted: boolean;
  message: string | null;
}

export interface PreferencesSaveResult {
  ok: boolean;
  message: string | null;
}

function defaultResult(): PreferencesLoadResult {
  return {
    preferences: { ...DEFAULT_PREFERENCES, modalities: { ...DEFAULT_PREFERENCES.modalities } },
    persisted: false,
    message: null,
  };
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Loads preferences from localStorage with corrupt-data fallback. */
export function loadPreferences(storage?: StorageLike | null): PreferencesLoadResult {
  const store = resolveStorage(storage);
  if (!store) {
    return { ...defaultResult(), message: "Local settings storage is unavailable. Changes stay in memory for this session." };
  }
  let text: string | null;
  try {
    text = store.getItem(PREFS_KEY);
  } catch {
    return { ...defaultResult(), message: "Local settings storage is blocked. Changes stay in memory for this session." };
  }
  if (text === null) return { ...defaultResult(), persisted: true };
  try {
    const parsed: unknown = JSON.parse(text);
    return { preferences: migratePreferences(parsed), persisted: true, message: null };
  } catch {
    return { ...defaultResult(), persisted: true, message: "Saved settings were damaged and were reset to defaults." };
  }
}

/** Saves preferences to localStorage. Returns ok=false when the write failed. */
export function savePreferences(preferences: Preferences, storage?: StorageLike | null): PreferencesSaveResult {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, message: "Local settings storage is unavailable. Changes stay in memory for this session." };
  try {
    store.setItem(PREFS_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...preferences }));
    return { ok: true, message: null };
  } catch {
    return { ok: false, message: "Local settings storage is full or blocked. Changes stay in memory for this session." };
  }
}

/** Removes saved preferences (used by Delete All Local Data). */
export function clearPreferences(storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(PREFS_KEY);
  } catch {
    // Nothing else to do in restricted storage modes.
  }
}

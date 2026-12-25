import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { buildConfigBundle, parseConfigBundle, toActionMapping } from "./configBundle";
import { IdbBackend, MemoryBackend } from "./idb";
import type { StorageBackend } from "./idb";
import { LocalStore } from "./localStore";
import {
  migrateGestureDefinition,
  migrateGestureSample,
  migratePreferences,
  migrateStoredMapping,
} from "./migrations";
import { clearPreferences, loadPreferences, savePreferences } from "./prefs";
import { DEFAULT_PREFERENCES, PREFS_KEY, SCHEMA_VERSION } from "./types";
import type { GestureDefinition, GestureSample, StoredMapping } from "./types";

function makeDefinition(id: string, name: string): GestureDefinition {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    name,
    modality: "hand",
    baseGesture: "pinch",
    thresholds: { enter: 0.7, exit: 0.45, cooldownMs: 120 },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function makeSample(id: string): GestureSample {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    gestureId: "def-1",
    modality: "hand",
    normalizedLandmarks: [new Float32Array(63).fill(0.25), new Float32Array(63).fill(0.5)],
    durationMs: 900,
    createdAt: 2000,
  };
}

function makeMapping(id: string): StoredMapping {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    scope: "air-canvas",
    modality: "hand",
    gestureId: "pinch",
    actionId: "canvas.clear",
    enabled: true,
  };
}

describe("IndexedDB round trip", () => {
  it("stores and lists definitions, landmark-only samples, and mappings", async () => {
    const backend = new IdbBackend(new IDBFactory(), `gestumotion-test-${Date.now()}`);
    const store = new LocalStore({ backend });
    await store.putDefinition(makeDefinition("def-1", "Slow Pinch"));
    await store.putSample(makeSample("sample-1"));
    await store.putMapping(makeMapping("map-1"));

    const definitions = await store.listDefinitions();
    const samples = await store.listSamples();
    const mappings = await store.listMappings();
    expect(definitions).toHaveLength(1);
    expect(definitions[0].name).toBe("Slow Pinch");
    expect(samples).toHaveLength(1);
    expect(samples[0].normalizedLandmarks).toHaveLength(2);
    expect(Array.from(samples[0].normalizedLandmarks[0])).toHaveLength(63);
    expect(samples[0].normalizedLandmarks[0][0]).toBeCloseTo(0.25);
    expect(mappings).toHaveLength(1);
    expect(mappings[0].actionId).toBe("canvas.clear");

    await store.deleteDefinition("def-1");
    await store.deleteSample("sample-1");
    await store.deleteMapping("map-1");
    expect(await store.listDefinitions()).toHaveLength(0);
    expect(await store.listSamples()).toHaveLength(0);
    expect(await store.listMappings()).toHaveLength(0);
  });

  it("deleteAll clears all stores and keeps the store usable", async () => {
    const backend = new IdbBackend(new IDBFactory(), `gestumotion-delete-${Date.now()}`);
    const store = new LocalStore({ backend });
    await store.putDefinition(makeDefinition("def-1", "One"));
    await store.putMapping(makeMapping("map-1"));
    await store.deleteAll();
    expect(await store.listDefinitions()).toHaveLength(0);
    expect(await store.listMappings()).toHaveLength(0);
    await store.putDefinition(makeDefinition("def-2", "Two"));
    expect(await store.listDefinitions()).toHaveLength(1);
    expect(store.getMode()).toBe("indexeddb");
  });

  it("sanitizes corrupt records when reading back", async () => {
    const factory = new IDBFactory();
    const name = `gestumotion-corrupt-${Date.now()}`;
    const backend = new IdbBackend(factory, name, 1);
    await backend.putDefinition(makeDefinition("good", "Good"));
    // Directly write a corrupt record into the same database.
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(name, 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("gestureDefinitions", "readwrite");
      tx.objectStore("gestureDefinitions").put({ id: "bad", name: "" });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const list = await backend.listDefinitions();
    expect(list.map((d) => d.id)).toEqual(["good"]);
  });
});

describe("quota-exceeded fallback", () => {
  it("switches to in-memory storage and keeps the write when IndexedDB is full", async () => {
    const failing: StorageBackend = {
      mode: "indexeddb",
      listDefinitions: async () => [],
      putDefinition: async () => {
        const error = new Error("Quota exceeded");
        Object.assign(error, { name: "QuotaExceededError" });
        throw error;
      },
      deleteDefinition: async () => undefined,
      listSamples: async () => [],
      putSample: async () => undefined,
      deleteSample: async () => undefined,
      listMappings: async () => [],
      putMapping: async () => undefined,
      deleteMapping: async () => undefined,
      deleteAll: async () => undefined,
    };
    const onModeChange = vi.fn();
    const store = new LocalStore({ backend: failing, fallback: new MemoryBackend(), onModeChange });
    await store.putDefinition(makeDefinition("def-1", "Fallback"));
    expect(store.getMode()).toBe("memory");
    expect(onModeChange).toHaveBeenCalledWith("memory", expect.stringMatching(/full/i));
    const list = await store.listDefinitions();
    expect(list.map((d) => d.id)).toEqual(["def-1"]);
  });
});

describe("schema migration", () => {
  it("upgrades old records and rejects corrupt or future records", () => {
    const upgraded = migrateGestureDefinition({
      id: "old",
      name: "Old rule",
      baseGesture: "open_palm",
      thresholds: { enter: 0.7, exit: 0.4, cooldownMs: 100 },
    });
    expect(upgraded).toMatchObject({ schemaVersion: SCHEMA_VERSION, name: "Old rule", baseGesture: "open_palm" });
    expect(migrateGestureDefinition({ id: "bad", name: "" })).toBeNull();
    expect(migrateGestureDefinition({ id: "future", name: "Future", schemaVersion: 99 })).toBeNull();

    const sample = migrateGestureSample({
      id: "s1",
      gestureId: "pinch",
      normalizedLandmarks: [[0.1, 0.2]],
      durationMs: 50,
    });
    expect(sample).toBeNull();
    const validLandmarks = Array.from({ length: 63 }, () => 0.1);
    const migratedSample = migrateGestureSample({
      id: "s2",
      gestureId: "pinch",
      normalizedLandmarks: [validLandmarks],
      durationMs: 50,
    });
    expect(migratedSample?.normalizedLandmarks[0]).toBeInstanceOf(Float32Array);

    expect(migrateStoredMapping({ id: "m", gestureId: "pinch", actionId: "canvas.clear" })).toMatchObject({
      schemaVersion: SCHEMA_VERSION,
      scope: "*",
      enabled: true,
    });
    expect(migrateStoredMapping({ id: "m", gestureId: "nope", actionId: "canvas.clear" })).toBeNull();
    expect(migratePreferences({ mirror: false, smoothingMinCutoff: 999 }).smoothingMinCutoff).toBe(4);
    expect(migratePreferences(null)).toEqual(DEFAULT_PREFERENCES);
  });
});

describe("preferences persistence", () => {
  it("saves, loads, and clears preferences", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
    expect(loadPreferences(storage)).toMatchObject({ persisted: true, preferences: DEFAULT_PREFERENCES });
    const next = { ...DEFAULT_PREFERENCES, mirror: false, smoothingBeta: 0.05 };
    expect(savePreferences(next, storage)).toEqual({ ok: true, message: null });
    expect(JSON.parse(data.get(PREFS_KEY) ?? "{}").schemaVersion).toBe(SCHEMA_VERSION);
    expect(loadPreferences(storage).preferences).toMatchObject({ mirror: false, smoothingBeta: 0.05 });
    clearPreferences(storage);
    expect(loadPreferences(storage).preferences.mirror).toBe(true);
  });

  it("falls back cleanly when storage is blocked or corrupt", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
    };
    const blockedLoad = loadPreferences(blocked);
    expect(blockedLoad.persisted).toBe(false);
    expect(blockedLoad.preferences).toEqual(DEFAULT_PREFERENCES);
    expect(blockedLoad.message).toMatch(/memory/i);
    expect(savePreferences(DEFAULT_PREFERENCES, blocked).ok).toBe(false);

    const corrupt = {
      getItem: () => "{not json",
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    const corruptLoad = loadPreferences(corrupt);
    expect(corruptLoad.preferences).toEqual(DEFAULT_PREFERENCES);
    expect(corruptLoad.message).toMatch(/reset/i);
  });
});

describe("configuration JSON import and export", () => {
  const bundle = () =>
    buildConfigBundle(
      { ...DEFAULT_PREFERENCES, mirror: false },
      [makeDefinition("def-1", "Slow Pinch")],
      [makeMapping("map-1")],
    );

  it("round-trips a valid bundle", () => {
    const result = parseConfigBundle(JSON.stringify(bundle()));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.preferences.mirror).toBe(false);
      expect(result.bundle.gestureDefinitions).toHaveLength(1);
      expect(toActionMapping(result.bundle.actionMappings[0])).toMatchObject({
        gestureId: "pinch",
        actionId: "canvas.clear",
        experienceScope: "air-canvas",
      });
    }
  });

  it("rejects bad JSON, invalid fields, unknown gestures, and conflicting mappings", () => {
    expect(parseConfigBundle("{oops").ok).toBe(false);
    const badPrefs = { ...bundle(), preferences: { ...bundle().preferences, mirror: "yes" } };
    expect(parseConfigBundle(JSON.stringify(badPrefs)).ok).toBe(false);
    const badGesture = {
      ...bundle(),
      gestureDefinitions: [{ ...makeDefinition("d", "Bad"), baseGesture: "nope" }],
    };
    expect(parseConfigBundle(JSON.stringify(badGesture)).ok).toBe(false);
    const conflicting = {
      ...bundle(),
      actionMappings: [makeMapping("a"), { ...makeMapping("b"), gestureId: "pinch" }],
    };
    const conflictResult = parseConfigBundle(JSON.stringify(conflicting));
    expect(conflictResult.ok).toBe(false);
    if (!conflictResult.ok) expect(conflictResult.error).toMatch(/conflict/i);
  });
});

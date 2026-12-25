import {
  migrateGestureDefinition,
  migrateGestureSample,
  migrateStoredMapping,
} from "./migrations";
import { DB_NAME, DB_VERSION, SCHEMA_VERSION, STORE_NAMES } from "./types";
import type { GestureDefinition, GestureSample, StoredMapping } from "./types";

export type StorageMode = "indexeddb" | "memory";

export interface StorageBackend {
  readonly mode: StorageMode;
  listDefinitions(): Promise<GestureDefinition[]>;
  putDefinition(definition: GestureDefinition): Promise<void>;
  deleteDefinition(id: string): Promise<void>;
  listSamples(): Promise<GestureSample[]>;
  putSample(sample: GestureSample): Promise<void>;
  deleteSample(id: string): Promise<void>;
  listMappings(): Promise<StoredMapping[]>;
  putMapping(mapping: StoredMapping): Promise<void>;
  deleteMapping(id: string): Promise<void>;
  deleteAll(): Promise<void>;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
  });
}

/** Real IndexedDB backend for gestumotion-db v1 (landmarks only, never video). */
export class IdbBackend implements StorageBackend {
  readonly mode = "indexeddb" as const;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly factory: IDBFactory,
    private readonly dbName: string = DB_NAME,
    private readonly version: number = DB_VERSION,
  ) {}

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try {
        request = this.factory.open(this.dbName, this.version);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of STORE_NAMES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: "id" });
          }
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB could not be opened."));
      request.onblocked = () => reject(new Error("IndexedDB is blocked by another tab."));
    });
    this.dbPromise.catch(() => {
      this.dbPromise = null;
    });
    return this.dbPromise;
  }

  private async list<T>(storeName: string, migrate: (raw: unknown) => T | null): Promise<T[]> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readonly");
    const raw = await requestResult(tx.objectStore(storeName).getAll());
    const out: T[] = [];
    for (const entry of raw) {
      const record = migrate(entry);
      if (record) out.push(record);
    }
    return out;
  }

  private async put(storeName: string, value: unknown): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    await transactionDone(tx);
  }

  private async remove(storeName: string, id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(id);
    await transactionDone(tx);
  }

  listDefinitions(): Promise<GestureDefinition[]> {
    return this.list("gestureDefinitions", migrateGestureDefinition);
  }

  putDefinition(definition: GestureDefinition): Promise<void> {
    return this.put("gestureDefinitions", { ...definition, schemaVersion: SCHEMA_VERSION });
  }

  deleteDefinition(id: string): Promise<void> {
    return this.remove("gestureDefinitions", id);
  }

  listSamples(): Promise<GestureSample[]> {
    return this.list("gestureSamples", migrateGestureSample);
  }

  putSample(sample: GestureSample): Promise<void> {
    return this.put("gestureSamples", { ...sample, schemaVersion: SCHEMA_VERSION });
  }

  deleteSample(id: string): Promise<void> {
    return this.remove("gestureSamples", id);
  }

  listMappings(): Promise<StoredMapping[]> {
    return this.list("actionMappings", migrateStoredMapping);
  }

  putMapping(mapping: StoredMapping): Promise<void> {
    return this.put("actionMappings", { ...mapping, schemaVersion: SCHEMA_VERSION });
  }

  deleteMapping(id: string): Promise<void> {
    return this.remove("actionMappings", id);
  }

  async deleteAll(): Promise<void> {
    let db: IDBDatabase | null = null;
    try {
      db = await this.open();
    } catch {
      // The database was never opened; deleting it below still clears old data.
    }
    if (db) {
      const tx = db.transaction([...STORE_NAMES], "readwrite");
      for (const name of STORE_NAMES) tx.objectStore(name).clear();
      await transactionDone(tx);
      db.close();
    }
    this.dbPromise = null;
    await new Promise<void>((resolve, reject) => {
      const request = this.factory.deleteDatabase(this.dbName);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("IndexedDB could not be deleted."));
      request.onblocked = () => resolve();
    });
  }
}

/** In-memory fallback used when IndexedDB is blocked, full, or unavailable. */
export class MemoryBackend implements StorageBackend {
  readonly mode = "memory" as const;
  private definitions = new Map<string, GestureDefinition>();
  private samples = new Map<string, GestureSample>();
  private mappings = new Map<string, StoredMapping>();

  async listDefinitions(): Promise<GestureDefinition[]> {
    return [...this.definitions.values()].map((d) => ({
      ...d,
      thresholds: { ...d.thresholds },
    }));
  }

  async putDefinition(definition: GestureDefinition): Promise<void> {
    this.definitions.set(definition.id, {
      ...definition,
      thresholds: { ...definition.thresholds },
    });
  }

  async deleteDefinition(id: string): Promise<void> {
    this.definitions.delete(id);
  }

  async listSamples(): Promise<GestureSample[]> {
    return [...this.samples.values()].map((s) => ({
      ...s,
      normalizedLandmarks: s.normalizedLandmarks.map((frame) => new Float32Array(frame)),
    }));
  }

  async putSample(sample: GestureSample): Promise<void> {
    this.samples.set(sample.id, {
      ...sample,
      normalizedLandmarks: sample.normalizedLandmarks.map((frame) => new Float32Array(frame)),
    });
  }

  async deleteSample(id: string): Promise<void> {
    this.samples.delete(id);
  }

  async listMappings(): Promise<StoredMapping[]> {
    return [...this.mappings.values()].map((m) => ({ ...m }));
  }

  async putMapping(mapping: StoredMapping): Promise<void> {
    this.mappings.set(mapping.id, { ...mapping });
  }

  async deleteMapping(id: string): Promise<void> {
    this.mappings.delete(id);
  }

  async deleteAll(): Promise<void> {
    this.definitions.clear();
    this.samples.clear();
    this.mappings.clear();
  }
}

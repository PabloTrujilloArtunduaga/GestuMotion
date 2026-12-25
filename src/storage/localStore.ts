import { IdbBackend, MemoryBackend } from "./idb";
import type { StorageBackend, StorageMode } from "./idb";
import { DB_NAME, DB_VERSION, SCHEMA_VERSION } from "./types";
import type { GestureDefinition, GestureSample, StoredMapping } from "./types";

export interface LocalStoreOptions {
  backend?: StorageBackend;
  fallback?: MemoryBackend;
  dbFactory?: IDBFactory | null;
  onModeChange?: (mode: StorageMode, message: string) => void;
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { name?: string; message?: string; code?: number };
  return (
    record.name === "QuotaExceededError" ||
    record.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    record.code === 22 ||
    /quota/i.test(record.message ?? "")
  );
}

/**
 * Local-only persistence facade.
 * Uses IndexedDB when available. On open failure, SecurityError, or quota errors
 * it switches to in-memory storage for the rest of the session and reports the
 * change through `onModeChange`.
 */
export class LocalStore {
  private mode: StorageMode;
  private readonly backend: StorageBackend;
  private readonly fallback: MemoryBackend;
  private onModeChange: LocalStoreOptions["onModeChange"];
  private lastModeMessage: string | null = null;

  constructor(options: LocalStoreOptions = {}) {
    this.fallback = options.fallback ?? new MemoryBackend();
    this.onModeChange = options.onModeChange;
    if (options.backend) {
      this.backend = options.backend;
      this.mode = options.backend.mode;
    } else {
      const factory =
        options.dbFactory !== undefined
          ? options.dbFactory
          : typeof indexedDB !== "undefined"
            ? indexedDB
            : null;
      if (factory) {
        this.backend = new IdbBackend(factory, DB_NAME, DB_VERSION);
        this.mode = "indexeddb";
      } else {
        this.backend = this.fallback;
        this.mode = "memory";
        this.lastModeMessage = "IndexedDB is unavailable. Changes stay in memory for this session.";
      }
    }
  }

  getMode(): StorageMode {
    return this.mode;
  }

  getModeMessage(): string | null {
    return this.lastModeMessage;
  }

  setOnModeChange(handler: LocalStoreOptions["onModeChange"]): void {
    this.onModeChange = handler;
  }

  private switchToMemory(error: unknown): void {
    const message = isQuotaError(error)
      ? "Local storage is full. Changes stay in memory for this session."
      : "Local database storage is unavailable. Changes stay in memory for this session.";
    if (this.mode === "memory") {
      if (this.lastModeMessage !== message) this.lastModeMessage = message;
      return;
    }
    this.mode = "memory";
    this.lastModeMessage = message;
    this.onModeChange?.("memory", message);
  }

  private async run<T>(
    primary: (backend: StorageBackend) => Promise<T>,
    memory: (backend: MemoryBackend) => Promise<T>,
  ): Promise<T> {
    if (this.mode === "memory") return memory(this.fallback);
    try {
      return await primary(this.backend);
    } catch (error) {
      this.switchToMemory(error);
      return memory(this.fallback);
    }
  }

  listDefinitions(): Promise<GestureDefinition[]> {
    return this.run(
      (b) => b.listDefinitions(),
      (b) => b.listDefinitions(),
    );
  }

  putDefinition(definition: GestureDefinition): Promise<void> {
    const record = { ...definition, schemaVersion: SCHEMA_VERSION };
    return this.run(
      (b) => b.putDefinition(record),
      (b) => b.putDefinition(record),
    );
  }

  deleteDefinition(id: string): Promise<void> {
    return this.run(
      (b) => b.deleteDefinition(id),
      (b) => b.deleteDefinition(id),
    );
  }

  listSamples(): Promise<GestureSample[]> {
    return this.run(
      (b) => b.listSamples(),
      (b) => b.listSamples(),
    );
  }

  putSample(sample: GestureSample): Promise<void> {
    const record = { ...sample, schemaVersion: SCHEMA_VERSION };
    return this.run(
      (b) => b.putSample(record),
      (b) => b.putSample(record),
    );
  }

  deleteSample(id: string): Promise<void> {
    return this.run(
      (b) => b.deleteSample(id),
      (b) => b.deleteSample(id),
    );
  }

  listMappings(): Promise<StoredMapping[]> {
    return this.run(
      (b) => b.listMappings(),
      (b) => b.listMappings(),
    );
  }

  putMapping(mapping: StoredMapping): Promise<void> {
    const record = { ...mapping, schemaVersion: SCHEMA_VERSION };
    return this.run(
      (b) => b.putMapping(record),
      (b) => b.putMapping(record),
    );
  }

  deleteMapping(id: string): Promise<void> {
    return this.run(
      (b) => b.deleteMapping(id),
      (b) => b.deleteMapping(id),
    );
  }

  /** Replaces every mapping (used by JSON import). */
  async replaceMappings(mappings: readonly StoredMapping[]): Promise<void> {
    await this.deleteAllMappings();
    for (const mapping of mappings) {
      await this.putMapping({ ...mapping, schemaVersion: SCHEMA_VERSION });
    }
  }

  private async deleteAllMappings(): Promise<void> {
    const existing = await this.listMappings();
    for (const mapping of existing) await this.deleteMapping(mapping.id);
  }

  /** Replaces definitions and mappings together (used by JSON import). */
  async importConfig(
    definitions: readonly GestureDefinition[],
    mappings: readonly StoredMapping[],
  ): Promise<void> {
    const existingDefinitions = await this.listDefinitions();
    for (const definition of existingDefinitions) await this.deleteDefinition(definition.id);
    for (const definition of definitions) await this.putDefinition(definition);
    await this.replaceMappings(mappings);
  }

  async deleteAll(): Promise<void> {
    if (this.mode === "indexeddb") {
      try {
        await this.backend.deleteAll();
      } catch (error) {
        this.switchToMemory(error);
      }
    }
    await this.fallback.deleteAll();
  }
}

/** App-wide singleton used by the runtime, Gesture Studio, and Settings. */
export const localStore = new LocalStore();

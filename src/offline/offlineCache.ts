/**
 * Optional Service Worker offline cache (Phase 7).
 *
 * Opt-in only: nothing is registered or cached until the user turns on
 * "Offline cache" in Settings. The worker caches only same-origin app files
 * (shell, WASM, models) from the build manifest. It never sees camera data.
 */

import { trustedScriptUrl } from "../security/trustedTypes";

export type OfflineCacheState = "off" | "enabling" | "ready" | "error" | "unsupported";

export interface OfflineCacheResult {
  ok: boolean;
  status: OfflineCacheState;
  message: string;
  files?: number;
}

const CACHE_PREFIX = "gestumotion-offline-";
const PRECACHE_TIMEOUT_MS = 180_000;
const CONTROL_TIMEOUT_MS = 8_000;

function basePath(): string {
  const base = import.meta.env.BASE_URL || "/";
  return base.endsWith("/") ? base : `${base}/`;
}

export function offlineCacheSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    typeof caches !== "undefined"
  );
}

interface WorkerReply {
  type?: string;
  ok?: boolean;
  cached?: number;
  failed?: Array<{ path?: string; message?: string }>;
  done?: number;
  total?: number;
  files?: number;
}

/** Sends one message to the service worker and waits for its reply on a private port. */
function askWorker(
  worker: ServiceWorker,
  message: unknown,
  timeoutMs: number,
): Promise<WorkerReply> {
  return new Promise<WorkerReply>((resolve, reject) => {
    if (typeof MessageChannel === "undefined") {
      reject(new Error("MessageChannel is unavailable"));
      return;
    }
    const channel = new MessageChannel();
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      channel.port1.close();
      fn();
    };
    const timer = window.setTimeout(() => {
      finish(() => reject(new Error("The offline cache worker did not respond in time.")));
    }, timeoutMs);
    channel.port1.onmessage = (event: MessageEvent<WorkerReply>) => {
      const data = event.data ?? {};
      if (data.type === "PRECACHE_PROGRESS") return;
      finish(() => resolve(data));
    };
    channel.port1.onmessageerror = () => {
      finish(() => reject(new Error("The offline cache worker sent an invalid message.")));
    };
    worker.postMessage(message, [channel.port2]);
  });
}

function waitForActivated(worker: ServiceWorker): Promise<void> {
  if (worker.state === "activated") return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error("The offline cache worker did not activate in time."));
    }, CONTROL_TIMEOUT_MS);
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") {
        window.clearTimeout(timer);
        resolve();
      } else if (worker.state === "redundant") {
        window.clearTimeout(timer);
        reject(new Error("The offline cache worker stopped."));
      }
    });
  });
}

async function fetchManifest(base: string): Promise<string[]> {
  const response = await fetch(`${base}sw-manifest.json`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Manifest request failed with HTTP ${response.status}`);
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every((entry) => typeof entry === "string")) {
    throw new Error("Offline manifest is invalid");
  }
  return data;
}

/** Counts cached entries in every GestuMotion offline cache. */
export async function countCachedOfflineFiles(): Promise<number> {
  if (typeof caches === "undefined") return 0;
  let total = 0;
  const keys = await caches.keys();
  for (const key of keys) {
    if (!key.startsWith(CACHE_PREFIX)) continue;
    const cache = await caches.open(key);
    total += (await cache.keys()).length;
  }
  return total;
}

async function ensureRegistration(base: string): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(trustedScriptUrl(`${base}sw.js`), {
    scope: base,
  });
  await navigator.serviceWorker.ready;
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (!worker) throw new Error("The offline cache worker did not start.");
  await waitForActivated(worker);
  return registration;
}

async function precache(
  worker: ServiceWorker,
  urls: string[],
): Promise<OfflineCacheResult> {
  const reply = await askWorker(worker, { type: "PRECACHE", urls }, PRECACHE_TIMEOUT_MS);
  if (!reply.ok) {
    const first = reply.failed?.[0];
    const detail = first ? ` (${first.path || "file"}: ${first.message ?? "failed"})` : "";
    return {
      ok: false,
      status: "error",
      files: reply.cached ?? 0,
      message: `Offline cache could not save every file${detail}. Check browser storage space.`,
    };
  }
  const files = reply.cached ?? urls.length;
  return {
    ok: true,
    status: "ready",
    files,
    message: `Ready · ${files} files cached for offline use.`,
  };
}

/**
 * Turns the offline cache on: registers the worker and caches the build
 * manifest. If the manifest is already cached, it skips the download.
 */
export async function enableOfflineCache(): Promise<OfflineCacheResult> {
  if (!offlineCacheSupported()) {
    return {
      ok: false,
      status: "unsupported",
      message: "Offline cache is not supported in this browser.",
    };
  }
  const base = basePath();
  try {
    const registration = await ensureRegistration(base);
    const worker = registration.active;
    if (!worker) throw new Error("The offline cache worker is not active.");

    // While offline, do not fetch the manifest: use what is already cached.
    let manifest: string[] | null = null;
    if (navigator.onLine !== false) {
      try {
        manifest = await fetchManifest(base);
      } catch {
        manifest = null;
      }
    }

    const cached = await countCachedOfflineFiles();
    if (manifest === null) {
      if (cached > 0) {
        return {
          ok: true,
          status: "ready",
          files: cached,
          message: `Ready · ${cached} files cached for offline use.`,
        };
      }
      return {
        ok: false,
        status: "error",
        message: "Offline cache needs one online visit to download the app files.",
      };
    }
    if (cached >= manifest.length) {
      return {
        ok: true,
        status: "ready",
        files: cached,
        message: `Ready · ${cached} files cached for offline use.`,
      };
    }
    return await precache(worker, manifest);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Offline cache failed.";
    return { ok: false, status: "error", message: `Offline cache failed: ${detail}` };
  }
}

/** Turns the offline cache off: unregisters the worker and deletes its caches. */
export async function disableOfflineCache(): Promise<OfflineCacheResult> {
  if (!offlineCacheSupported()) {
    return { ok: true, status: "off", message: "Offline cache is off." };
  }
  const base = basePath();
  try {
    const registration = await navigator.serviceWorker.getRegistration(base);
    if (registration) {
      const worker = registration.active;
      if (worker) {
        try {
          await askWorker(worker, { type: "CLEAR" }, CONTROL_TIMEOUT_MS);
        } catch {
          // The cache cleanup below still runs from the page.
        }
      }
      await registration.unregister();
    }
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => key.startsWith(CACHE_PREFIX)).map((key) => caches.delete(key)),
    );
    return {
      ok: true,
      status: "off",
      message: "Offline cache is off. Cached app files were removed.",
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Cleanup failed.";
    return { ok: false, status: "error", message: `Offline cache cleanup failed: ${detail}` };
  }
}

/** Syncs the worker state with the saved preference and reports a short status. */
export async function syncOfflineCache(
  enabled: boolean,
  onStatus: (status: OfflineCacheState, message: string) => void,
): Promise<void> {
  if (!enabled) {
    if (!offlineCacheSupported()) {
      onStatus("off", "Offline cache is off.");
      return;
    }
    const base = basePath();
    const hadWorker = await navigator.serviceWorker
      .getRegistration(base)
      .then((registration) => Boolean(registration))
      .catch(() => false);
    const result = await disableOfflineCache();
    onStatus(result.status, hadWorker ? result.message : "Offline cache is off.");
    return;
  }
  onStatus("enabling", "Caching app files for offline use…");
  const result = await enableOfflineCache();
  onStatus(result.status, result.message);
}

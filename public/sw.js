/*
 * GestuMotion optional offline cache service worker (Phase 7).
 *
 * Only runs after the user turns on "Offline cache" in Settings. It caches
 * same-origin app files from dist/sw-manifest.json (shell, WASM, models) and
 * serves them when the network is unavailable. It never handles camera
 * streams, landmark data, or requests to other origins.
 */
const CACHE_PREFIX = "gestumotion-offline-";
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const MANIFEST_PATH = "sw-manifest.json";
const WORKER_PATH = "sw.js";

const scoped = (path) => new URL(path, self.registration.scope).href;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function precache(urls, port) {
  const cache = await caches.open(CACHE_NAME);
  const keep = new Set();
  let cached = 0;
  const failed = [];
  for (let i = 0; i < urls.length; i += 1) {
    const path = urls[i];
    const url = scoped(path);
    keep.add(url);
    try {
      const response = await fetch(url, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await cache.put(url, response);
      cached += 1;
    } catch (error) {
      failed.push({ path, message: String((error && error.message) || error) });
    }
    if (port) port.postMessage({ type: "PRECACHE_PROGRESS", done: i + 1, total: urls.length });
  }
  if (failed.length === 0) {
    // Remove files from older builds so the offline cache stays small.
    const requests = await cache.keys();
    await Promise.all(
      requests.filter((request) => !keep.has(request.url)).map((request) => cache.delete(request)),
    );
  }
  return { ok: failed.length === 0, cached, failed };
}

async function clearCaches() {
  const keys = await caches.keys();
  await Promise.all(
    keys.filter((key) => key.startsWith(CACHE_PREFIX)).map((key) => caches.delete(key)),
  );
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0] ? event.ports[0] : null;

  if (data.type === "PRECACHE") {
    const urls = Array.isArray(data.urls) ? data.urls.map(String) : [];
    event.waitUntil(
      precache(urls, port)
        .then((result) => port && port.postMessage({ type: "PRECACHE_RESULT", ...result }))
        .catch((error) =>
          port &&
          port.postMessage({
            type: "PRECACHE_RESULT",
            ok: false,
            cached: 0,
            failed: [{ path: "", message: String((error && error.message) || error) }],
          }),
        ),
    );
    return;
  }

  if (data.type === "CLEAR") {
    event.waitUntil(
      clearCaches()
        .then(() => port && port.postMessage({ type: "CLEAR_RESULT", ok: true }))
        .catch(() => port && port.postMessage({ type: "CLEAR_RESULT", ok: false })),
    );
    return;
  }

  if (data.type === "STATUS") {
    event.waitUntil(
      (async () => {
        let files = 0;
        const keys = await caches.keys();
        for (const key of keys) {
          if (!key.startsWith(CACHE_PREFIX)) continue;
          const cache = await caches.open(key);
          files += (await cache.keys()).length;
        }
        if (port) port.postMessage({ type: "STATUS_RESULT", files });
      })(),
    );
  }
});

async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  const indexUrl = scoped("index.html");
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === "basic") {
      cache.put(indexUrl, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (error) {
    // ignoreVary: module/CORS requests send an Origin header that differs from
    // the precache request, and the static server sets "Vary: Origin".
    const cached = await cache.match(indexUrl, { ignoreVary: true });
    if (cached) return cached;
    throw error;
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === "basic") {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const workerPath = new URL(scoped(WORKER_PATH)).pathname;
  const manifestPath = new URL(scoped(MANIFEST_PATH)).pathname;
  if (url.pathname === workerPath || url.pathname === manifestPath) return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request));
    return;
  }
  event.respondWith(handleAsset(request));
});

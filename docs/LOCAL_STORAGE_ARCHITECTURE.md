# Local Storage Architecture

All persistence in GestuMotion is **100% local to the browser**. Zero data is synced to any server.

## 1. Storage Tier Split

| Store | Mechanism | Data Stored | Size Limit / Budget |
|---|---|---|---|
| **Preferences** | `localStorage` (`gestumotion:prefs:v1`) | Theme density, mirror camera, reduced motion, last selected deviceId, smoothing preset, active modalities, onboarding completed flag | < 50 KB |
| **Rich Local Data** | `IndexedDB` (`gestumotion-db`, version `1`) | Custom gesture definitions & landmark-only recordings, action mappings, Air Canvas saved snapshots, optional cached user `.glb` metadata | User-bounded (warn > 50 MB) |
| **Static Assets (Optional)** | Service Worker Cache Storage | App shell, `wasm/`, `.task` model binaries for offline use | ~25–45 MB depending on models enabled |

## 2. IndexedDB Object Stores

- `gestureDefinitions`: `{ id, name, modality, rules, thresholds, createdAt, updatedAt }`
- `gestureSamples`: `{ id, gestureId, modality, normalizedLandmarks: Float32Array[], durationMs, createdAt }` — **landmarks only, never video frames or images.**
- `actionMappings`: `{ id, scope, gestureId, actionId, enabled }`
- `canvasSnapshots`: `{ id, title, pngBlob, strokeMetaJson, createdAt, updatedAt }`

## 3. Schema Versioning & Migration
- Every persisted record includes `schemaVersion: number`.
- On startup, a pure migration helper upgrades older schemas cleanly or resets corrupt records safely with a non-destructive toast notice.

## 4. User Control (Privacy by Design)
In **Settings → Local Data**, users have explicit one-click controls:
- **View Storage Usage** (`navigator.storage.estimate()`).
- **Export Configuration (JSON)** (preferences, gesture definitions, mappings).
- **Import Configuration (JSON)** (strict schema validation before write).
- **Delete Individual Recordings / Snapshots**.
- **Delete All Local Data** (clears `localStorage`, deletes `gestumotion-db`, optionally clears service worker model cache).

## 5. Graceful Private Browsing Fallback
If `localStorage` or `IndexedDB` throws `QuotaExceededError` or `SecurityError` (strict private mode), GestuMotion operates in **in-memory session mode** and notifies the user that changes won't persist after closing the tab.

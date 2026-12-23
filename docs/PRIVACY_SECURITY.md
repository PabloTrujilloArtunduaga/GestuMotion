# Privacy & Security Architecture

## 1. Zero-Upload Guarantee
- **Camera frames never leave the device.** No video, audio, snapshots, or landmark telemetry are transmitted to any server, analytics provider, or external API.
- **No biometric identification:** GestuMotion never identifies users, tracks faces across sessions, or infers emotions/psychological state.
- **Explicit permission:** Camera access is requested **only** after the user clicks **Enable Camera**. Audio tracks (`audio: false`) are never requested.

## 2. Self-Hosted Assets vs Remote Inference
It is vital to clearly distinguish:
- **Static Asset Download (Allowed):** Fetching the app's own self-hosted WASM runtime (`public/wasm/`) and `.task` weights (`public/models/`) from the static origin (cached locally).
- **Remote Inference (Forbidden):** Sending user camera frames or landmarks to a third-party server for processing.

Self-hosting eliminates runtime dependencies on `cdn.jsdelivr.net` or `storage.googleapis.com` and improves privacy transparency.

## 3. Camera Lifecycle & Visual State
- **Active Hardware Indicator:** Whenever a `MediaStream` is live, the UI displays an unmistakable **CAM LIVE** tally indicator (`#E85D3F`).
- **Immediate Cleanup:** Clicking **Stop**, switching off camera, or revoking permission immediately stops every `MediaStreamTrack` (`track.stop()`), releasing the physical webcam LED.
- **Permission Revocation:** Listen to `track.onended` and Permissions API changes to transition cleanly to No-Camera Mode.

## 4. Local Data & Biometric Privacy
- Custom gesture recordings store **normalized landmark coordinates only**, never video clips or still frames.
- Users can inspect storage usage, export JSON configs, and wipe everything via **Settings → Delete All Local Data**.
- No footage is recorded by default (PNG export in Air Canvas is explicit user action only).

## 5. Frontend Security Controls
- **HTTPS Requirement:** `getUserMedia` requires a secure context (`https://` or `localhost`).
- **Content Security Policy (CSP):** Restrict `connect-src 'self'`, `img-src 'self' blob: data:`, `script-src 'self' 'wasm-unsafe-eval'` (required for WASM), `worker-src 'self' blob:`.
- **Safe Local File Imports (`.glb`/`.gltf` & JSON):** Validate file extensions, enforce max file size (e.g., 25 MB for `.glb`), parse JSON configs against strict schema validation before updating store or IndexedDB.
- **Dependency Hygiene:** Audit npm packages (`npm audit`) before release; keep dependency count minimal.

# Architecture Decision Records (ADRs)

## ADR-001: Modular MediaPipe Landmarkers vs Unified `HolisticLandmarker`
- **Status:** Accepted
- **Context:** GestuMotion supports hand, face, and body interactions across independent experiences.
- **Decision:** Default to **Option B — Independent MediaPipe Tasks Vision modules** (`HandLandmarker` first, lazy `FaceLandmarker` / `PoseLandmarker`) orchestrated inside one Web Worker. Keep `HolisticLandmarker` as an experimental opt-in preset for high-end hardware.
- **Consequences:** Faster initial load, lower memory/compute for single-modality views, cleaner modularity. Slightly more orchestration logic in `vision.worker.ts`.

## ADR-002: Web Worker Inference & Zero-React-Rerender Tracking Pipeline
- **Status:** Accepted
- **Context:** Live inference + 60 FPS Canvas/3D rendering will stutter if landmark updates enter React state.
- **Decision:** Run ML inference in a dedicated Web Worker with `OffscreenCanvas` + transferable `ImageBitmap` backpressure. Store 30–60 Hz tracking outputs in mutable refs/ring buffers; throttle Zustand UI snapshots to ≤10 Hz.
- **Consequences:** Smooth UI responsiveness and zero frame queuing; requires strict `frame.close()` hygiene.

## ADR-003: Self-Hosted WASM & `.task` Assets
- **Status:** Accepted
- **Context:** Reference repos using `cdn.jsdelivr.net` / `storage.googleapis.com` fail offline and weaken privacy guarantees.
- **Decision:** Copy `@mediapipe/tasks-vision` WASM to `public/wasm/` and bundle `.task` weights in `public/models/` (with Apache-2.0 third-party notice).
- **Consequences:** Zero external runtime requests; larger static deployment (~7.5 MB hand model initially, lazy face/pose).

## ADR-004: Deterministic Rule-Based Gesture Engine First
- **Status:** Accepted
- **Context:** Custom gesture recognition can use heuristic rules or neural classifiers.
- **Decision:** Implement pure-TypeScript deterministic rules with One Euro smoothing, hysteresis (`enter`/`exit`/`margin`/`debounceMs`), cooldowns, and ring-buffer dynamic motions. Defer k-NN/DTW or TF.js until real data proves rules insufficient.
- **Consequences:** Transparent, fast, zero-training, unit-testable with synthetic JSON fixtures.

## ADR-005: Strict Frontend-Only Architecture
- **Status:** Accepted
- **Context:** Product vision mandates privacy, zero API keys, and zero backend cost.
- **Decision:** Prohibit custom servers, cloud inference, external DBs, and auth. Use static hosting + `localStorage` + `IndexedDB`.
- **Consequences:** Ultimate privacy and simple deployment; no cross-device cloud sync.

## ADR-006: Typed `ExperienceRegistry` Instead of Heavy Plugin Sandbox
- **Status:** Accepted
- **Context:** Independent experiences need clean isolation and lazy loading without over-engineering.
- **Decision:** Use a plain typed `Map<string, ExperienceDefinition>` with dynamic `import()` and strict cleanup contracts.
- **Consequences:** Minimal boilerplate, strong TypeScript safety, easy future expansion.

## ADR-007: WebGL2 Baseline with Optional WebGPU Enhancement
- **Status:** Accepted
- **Context:** WebGPU is widely available (~89–90% in 2026) but still uneven on Firefox Linux/Android and older drivers.
- **Decision:** Target WebGL2 as the mandatory baseline for MediaPipe GPU delegate and Three.js; gate WebGPU behind runtime feature detection only for optional future shaders.
- **Consequences:** Broad reliable compatibility today with a clean upgrade path.

## ADR-008: *Optical Bench* Visual System & Zero-Runtime CSS Tokens
- **Status:** Accepted
- **Context:** Most webcam gesture demos look like neon cyberpunk or generic AI dashboards.
- **Decision:** Adopt matte charcoal `#111214`, vermilion-amber signal `#E85D3F`, optical teal `#2FA89B`, `Space Grotesk` + `JetBrains Mono`, implemented via zero-runtime CSS Custom Properties.
- **Consequences:** Distinctive instrument-grade identity, strong WCAG 2.2 AA contrast, zero CSS-in-JS overhead.

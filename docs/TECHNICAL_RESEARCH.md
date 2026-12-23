# Technical Research

This document summarizes official capabilities, maturity, and constraints of the core web and computer vision technologies planned for GestuMotion (verified as of late 2026).

## 1. MediaPipe Tasks Vision (`@mediapipe/tasks-vision`)

- **Verified Latest Package:** `1.5.0` (Apache-2.0).
- **Runtime:** WebAssembly (WASM) + optional WebGL GPU delegate (`delegate: "GPU"` or `"CPU"`).
- **Running Modes:** `IMAGE`, `VIDEO` (synchronous `detectForVideo(source, timestampMs)`), and `LIVESTREAM` (callback-based). In Web Workers, `VIDEO` mode with transferred `ImageBitmap` provides deterministic backpressure control—you only send the next frame when the worker is ready.

### Individual Tasks Evaluated
| Task | Output Landmarks | Optional Outputs | Notes for GestuMotion |
|---|---|---|---|
| **Hand Landmarker** | 21 2D normalized + 21 metric world landmarks per hand (`numHands`: 1–2), handedness | — | Primary MVP module. Fast (~10–25 ms GPU on mid-range laptop). |
| **Face Landmarker** | 478 3D face landmarks (incl. iris) | 52 ARKit-style blendshapes, facial transformation matrix | Used **only** for head pose (yaw/pitch/roll), blink, and mouth-open triggers. Never for identity or emotion claims. |
| **Pose Landmarker** | 33 2D normalized + 33 world landmarks | Segmentation mask (off by default for perf) | Lite/Full/Heavy variants; Lite recommended for browser real-time posture/arms. |
| **Gesture Recognizer** | 21 hand landmarks + 7 built-in gesture classes (`Closed_Fist`, `Open_Palm`, `Pointing_Up`, `Thumb_Down`, `Thumb_Up`, `Victory`, `ILoveYou`) | Custom `.task` classifier support | Useful baseline benchmark; less flexible than GestuMotion's rule-based engine with configurable hysteresis. |
| **Holistic Landmarker** | Unified 553 landmarks (33 pose + 478 face + 2×21 hands) | Face blendshapes, pose mask | Supported on web in `@mediapipe/tasks-vision`, but heavier memory/compute footprint. Treated as opt-in high-end preset. |

**Important Physical Depth Limitation:** MediaPipe "world landmarks" are **model-estimated** 3D coordinates relative to a canonical origin (wrist/hip midpoint), **not** metric sensor depth from a LiDAR/ToF camera. Monocular RGB webcams cannot measure true physical distance reliably without calibration against known object size.

## 2. Web Workers, `OffscreenCanvas`, and `ImageBitmap`

- **Why:** Running WASM/WebGL inference on the main thread blocks input handling, CSS transitions, and Three.js rendering.
- **Zero-Copy Transfer:** `createImageBitmap(video)` creates a GPU-friendly bitmap transferred via `worker.postMessage({ frame, timestamp }, [frame])`. **Critical invariant:** the worker MUST call `frame.close()` in a `finally` block to prevent severe GPU memory leaks.
- **Browser Nuance:** WebGL inside a Worker requires `OffscreenCanvas` WebGL2 context support (Chrome 69+, Firefox 105+, Safari 16.4+). If `OffscreenCanvas` WebGL fails, fallback to `delegate: "CPU"` inside the worker or controlled main-thread scheduling with adaptive frame skipping.
- **Backpressure:** Never enqueue frames blindly with `requestAnimationFrame`. Use an `inFlight` boolean flag (or latest-frame-wins single-slot buffer) so slow devices drop stale frames instead of building latency queues.

## 3. WebGL2 vs WebGPU (2026 Status)

- **WebGL2:** Universal across modern desktop and mobile browsers (~97%+ coverage). Primary, rock-solid rendering and MediaPipe GPU delegate target.
- **WebGPU:** ~89–90% global coverage in 2026:
  - Chrome/Edge desktop: default since v113.
  - Safari: default starting Safari 26 (macOS/iOS/iPadOS/visionOS 26).
  - Firefox: default on Windows (v141+) and Apple Silicon macOS (v145–147+); Linux/Android still flag- or rollout-dependent.
- **Recommendation:** Build strictly on **WebGL2** for reliability and compatibility. Use feature detection (`if (navigator.gpu)`) strictly for optional future progressive enhancement in Motion Playground shaders—never as a hard requirement.

## 4. TensorFlow.js

- Mature browser ML runtime with WebGL, WASM, and WebGPU backends.
- Not needed for MVP/V1 (MediaPipe Tasks Vision already bundles optimized models and runtime).
- Keep in reserve **only** if Phase 5 Gesture Studio requires training/matching a tiny client-side custom gesture classifier (though a lightweight TypeScript k-NN/DTW matcher on normalized landmarks is far smaller and faster than pulling in TF.js).

## 5. React 19, TypeScript, Vite 8, Three.js

- **React 19.3.1** (MIT): Strict concurrent rendering; keep high-frequency 60 Hz tracking data out of React state.
- **Vite 8.4.4** (MIT): Fast ESM dev server, native Web Worker bundling (`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`), static asset copying for self-hosted WASM/models.
- **Three.js 0.187.0** (MIT) & **React Three Fiber 9.8.2** (MIT): Well-suited for 3D Manipulation Studio and Motion Playground; imperative `useFrame` reads directly from mutable tracking refs without triggering React re-renders.

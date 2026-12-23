# Performance Strategy

GestuMotion processes live video frames while rendering interactive Canvas 2D / WebGL experiences. **Triggering React re-renders on every landmark update is strictly prohibited.**

## 1. Realistic Performance Targets (Separate Metrics)

| Device Tier | Active Modality | Capture Res | Target Inference FPS | Target Render FPS | End-to-End Latency |
|---|---|---|---|---|---|
| **Low-End** (integrated GPU, 8 GB RAM) | Hand (1–2) | `480×360`–`640×480` | 12–20 FPS | 30–45 FPS | < 150 ms |
| **Mid-Range** (M1/M2, i5/Ryzen 5) | Hand (2) or Hand+Face | `640×480`–`1280×720` | 20–30 FPS | 45–60 FPS | < 100 ms |
| **High-End** (M3/M4 Pro, discrete GPU) | Hand+Face / Pose | `1280×720` | 30+ FPS | 60 FPS | < 70 ms |

*Explicit Honesty Note:* GestuMotion does **not** promise 60 FPS simultaneous hand + face + full-body tracking across all devices.

## 2. Core Engineering Rules

1. **Web Worker Offloading:** Run MediaPipe Tasks Vision inside `vision.worker.ts` using `OffscreenCanvas` WebGL2 delegate when available; fall back to CPU delegate safely.
2. **Zero-Copy Frame Transfer:** Use `createImageBitmap(video)` transferred via `[frame]` and **always** call `frame.close()` in a `finally` block.
3. **Single-Slot Backpressure:** Never queue multiple frames in the worker. Drop stale frames while `inFlight === true`.
4. **React Render Isolation:**
   - Raw & smoothed landmarks stay in mutable `TrackingBuffer` refs / `Float32Array`s.
   - Canvas 2D overlays and Three.js `useFrame` read directly from buffers.
   - Zustand HUD snapshots are throttled to **≤ 10 Hz** (telemetry bar ≤ 4 Hz).
5. **Lazy Code & Model Splitting:**
   - Do not load Three.js / R3F until 3D Manipulation Studio or Motion Playground is opened.
   - Do not fetch `face_landmarker.task` or `pose_landmarker_lite.task` until the user enables those modalities.
6. **Adaptive Quality Controller:** Monitor rolling 30-frame median inference time; if sustained above threshold (e.g., 65 ms), step down capture resolution or pose cadence automatically with a clear non-blocking indicator.
7. **Built-In Performance Telemetry:** Separate counters for **Inference FPS**, **Render FPS**, **Worker Round-Trip Latency (ms)**, **Dropped Frames**, and **Active Delegate (`GPU`/`CPU`)**.
8. **Memory Hygiene:** Cancel `requestAnimationFrame`, close unused landmarkers (`.close()`), stop `MediaStreamTrack`s, and dispose Three.js geometries/materials/textures on every experience unmount.

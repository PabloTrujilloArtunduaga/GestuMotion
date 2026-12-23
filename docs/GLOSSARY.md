# Glossary

| Term | Definition |
|---|---|
| **ActionMapper** | Component in `src/interaction/` resolving a recognized `{ modality, gestureId }` into a user-configured application action. |
| **Backpressure** | Flow-control pattern (`inFlight` single-slot gate) ensuring at most one video frame is processed by the Web Worker at a time, dropping stale frames to bound latency. |
| **Blendshapes** | Continuous `[0..1]` facial muscle movement coefficients output by `FaceLandmarker` (used strictly for head/blink/mouth controls, never emotion/identity). |
| **Cooldown** | Brief lockout window (`cooldownMs`) after a gesture ends to prevent rapid accidental re-triggering. |
| **Dead Zone** | Small neutral range around a resting cursor or head angle ignored to suppress micro-jitter. |
| **Debounce** | Minimum time (`debounceMs`) a candidate gesture score must remain above `enter` before activating. |
| **Delegate (`GPU`/`CPU`)** | MediaPipe execution backend; GPU uses WebGL acceleration, CPU uses WASM threads. |
| **Dwell Activation** | Accessibility interaction where holding selection steadily on a target for `dwellMs` triggers click/activate without pinching. |
| **ExperienceRegistry** | Lightweight typed registry (`Map<string, ExperienceDefinition>`) enabling lazy-loaded independent GestuMotion modules. |
| **Hysteresis** | Dual-threshold activation (`enter` > `exit`) preventing rapid state flickering when confidence hovers near a single threshold. |
| **Inference FPS** | Rate at which the ML model finishes processing frames (distinct from Render FPS). |
| **Landmark** | Detected 2D normalized (`[0..1]`) or model-estimated relative 3D coordinate on a hand, face, or body. |
| **Midas Touch Problem** | Classic HCI failure mode where natural resting or expressive movements unintentionally trigger commands. |
| **One Euro Filter** | Adaptive speed-based low-pass filter reducing jitter when stationary while preserving low lag during rapid motion. |
| **Optical Bench** | GestuMotion's selected visual identity inspired by matte charcoal motion labs, hairline guides, and calibrated vermilion/teal signals. |
| **Render FPS** | Rate at which Canvas 2D / Three.js draws frames to the display (target 45–60 FPS even when Inference FPS is 20–30). |
| **Synthetic Fixture** | Pre-recorded or mathematically generated JSON landmark sequence used to test the Gesture Engine deterministically without a webcam. |
| **TrackingBuffer** | Mutable pre-allocated ref/ring-buffer structure holding 30–60 Hz tracking state outside React. |

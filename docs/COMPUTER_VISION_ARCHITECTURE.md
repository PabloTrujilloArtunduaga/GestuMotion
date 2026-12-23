# Computer Vision Architecture

## 1. Option A (Unified Holistic) vs Option B (Modular Tasks)

| Criterion | Option A: `HolisticLandmarker` | Option B: Independent Modules (Recommended Default) |
|---|---|---|
| **Detection Quality** | Good combined output (553 landmarks) | Equivalent or higher; tunable per modality & confidence |
| **Performance** | Runs pose + face + hands **even if experience only needs hands** | Runs **only** required models; much faster for single-modality views |
| **Model Loading** | Large single bundle fetched upfront | Incremental lazy-load (`hand` first, `face`/`pose` on demand) |
| **Processing Latency** | Higher per-frame cost on integrated GPUs | Lower latency; independent frame scheduling possible |
| **Memory Consumption** | High GPU/WASM footprint simultaneously | Bounded; unused landmarkers can be `.close()`d |
| **Modularity** | Monolithic pipeline | High; matches GestuMotion's independent experiences |
| **Browser Compatibility** | More sensitive to WebGL memory limits on Safari/low-end | Safer; graceful per-task fallback |

**Decision (ADR-001):** Adopt **Option B (Independent Modules)** as the default architecture, orchestrated by a single `vision.worker.ts` model manager. Offer **Option A (`HolisticLandmarker`)** only as an opt-in experimental preset on verified high-end hardware.

## 2. Scheduling & Adaptive Quality

Do **not** run every enabled model on every video frame:
- **Backpressure:** At most 1 frame in flight per worker. Stale frames are skipped rather than queued.
- **Modality Cadence:**
  - `HandLandmarker`: every active inference tick (highest interaction priority).
  - `FaceLandmarker` (when enabled): every tick for head cursor, or every 2nd tick for ambient mode.
  - `PoseLandmarker` (when enabled): every 2nd tick for posture/inclination (moves slower than fingers).
- **Adaptive Quality Tiers:** If rolling 30-frame inference median exceeds budget (e.g., > 60 ms), automatically step down camera capture resolution (`1280×720` → `640×480` → `480×360`) or reduce `numHands` (2 → 1) with a non-intrusive status indicator.

## 3. Hand Tracking Specification
- 1 or 2 hands, 21 normalized 2D landmarks (`[0..1]`) + 21 model-estimated world 3D landmarks + handedness (`Left`/`Right` mirrored correctly for preview).
- Derived signals: palm center & normal orientation (cross product of wrist→index MCP and wrist→pinky MCP), finger curl ratios (0 = extended, 1 = curled), thumb–index pinch distance (normalized by palm width), grab ratio, pointing ray vector, swipe/circle velocity trajectories.

## 4. Face Tracking Specification
- 478 landmarks + optional 52 blendshapes & head transformation matrix.
- Derived signals: **Head orientation** (yaw, pitch, roll derived from transformation matrix relative to neutral calibration), **blink detection** (eye blink blendshapes with debounce), **mouth opening** (jawOpen blendshape).
- **Strict Ethical Boundary:** Face landmarks and blendshapes are **never** used to infer identity, demographics, emotional state, attention scoring, or psychological conditions.

## 5. Body / Pose Tracking Specification
- 33 landmarks (Lite model default for browser speed).
- Derived signals: shoulder/hip inclination angle, arm elevation (wrist above shoulder), torso sway, simple posture classification (upright, leaning left/right).
- **Tracking-Loss Handling:** Check landmark `visibility` / `presence` scores; mark body segments as `LOW_CONFIDENCE` or `LOST` instead of feeding noisy occluded coordinates downstream.

## 6. Coordinate & Depth Clarification
- **2D Normalized (`x, y` in `[0,1]`):** Image-plane coordinates relative to webcam frame. Reliable for cursor/pointing/overlay.
- **Estimated 3D World (`x, y, z`):** Neural-network-predicted relative coordinates centered on wrist/hips. Suitable for relative orientation and curl math.
- **Physical Metric Depth:** **NOT available** from an ordinary monocular RGB webcam. Never present Z estimates as exact centimeters or millimeters.

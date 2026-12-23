# Feature Catalog

Features are grouped by product module and assigned a release tier to prevent building every module in the first release.

## Release Tier Definitions
- **MVP (Phase 1–2):** Proves the core architecture, worker CV pipeline, gesture engine, and workspace UI.
- **V1 (Phase 3–4):** Adds multimodal tracking (face/pose), Accessibility Mode, Air Canvas, and 3D Manipulation Studio.
- **V1.5 (Phase 5–6):** Adds Gesture Studio, Motion Playground, local persistence polishing, and offline service worker.
- **V2 / Experimental (Phase 7+):** Motion Games, educational simulations, optional `HolisticLandmarker`, and local k-NN custom classifier.

## Module-by-Module Catalog

### 1. Motion Workspace (Core Shell)
- Explicit camera permission & device selector — **MVP**
- Start / Stop / Pause tracking with visible camera-active hardware indicator — **MVP**
- Toggleable mirrored camera preview & Optical Bench landmark skeleton overlay — **MVP**
- Active modality selector (`Hand` in MVP; `Face`, `Pose` in V1; `Holistic` in V2) — **MVP / V1**
- Live active gesture readout + confidence bar (throttled ≤10 Hz UI updates) — **MVP**
- Compact telemetry strip (Inference FPS, Render FPS, latency, delegate `GPU`/`CPU`) — **MVP**

### 2. Developer Playground (Diagnostics)
- Raw 2D normalized vs world 3D landmark inspector — **MVP**
- Live gesture score bars and hysteresis state (`IDLE` / `CANDIDATE` / `ACTIVE` / `COOLDOWN`) — **MVP**
- Filterable Interaction Event log (`GESTURE_*`, `HAND_*`, `TRACKING_*`) — **MVP**
- Worker lifecycle & model load timing readout — **MVP**
- Synthetic landmark fixture playback mode (test without webcam) — **V1**

### 3. Gesture Studio (Personalization)
- Configurable gesture-to-action mapping table (JSON import/export) — **V1**
- Sensitivity, dead zone, smoothing (`minCutoff`, `beta`), and cooldown sliders — **V1**
- Guided custom gesture definition builder (rule-based constraints) — **V1.5**
- Movement sequence recorder (landmarks only, never raw video) with false-positive preview — **V1.5**
- Local template/k-NN matching for dynamic custom gestures — **V2 (Experimental)**

### 4. Air Canvas (Creative)
- Index-finger air drawing with pinch-to-draw or palm-to-pause modes — **V1**
- One Euro smoothed Bézier/Catmull-Rom stroke rendering — **V1**
- Brush size, opacity, and curated Optical Bench pigment palette — **V1**
- Undo / Redo / Clear canvas + mouse/pointer drawing parity — **V1**
- Local gallery save (IndexedDB) and PNG export — **V1.5**

### 5. 3D Manipulation Studio (Spatial)
- Built-in parametric test objects (torus knot, faceted cube, sphere assembly) — **V1**
- Pinch-to-grab, palm-tilt rotation (quaternion-based), two-hand spread/pinch scale — **V1**
- Orbit/keyboard fallback controls for every transform — **V1**
- Material inspector (color, roughness, metalness) and lighting presets — **V1**
- Safe client-side drag-and-drop `.glb` / `.gltf` local model import (size-validated) — **V1.5**

### 6. Motion Playground (Generative)
- GPU-instanced Three.js particle swarm reacting to hand velocity and pinch force — **V1.5**
- Parametric morphing targets (sphere, torus, ring, free field) — **V1.5**
- Dynamic motion trail visualization and screenshot capture — **V1.5**

### 7. Accessibility Mode (Inclusive Control)
- Full keyboard shortcuts & pointer fallback across all views — **MVP**
- Reduced motion toggle synchronized with `prefers-reduced-motion` — **MVP**
- Head-orientation cursor/navigation & blink/mouth optional trigger — **V1**
- Dwell activation delay (200–2000 ms), larger hit targets, high-contrast focus rings — **V1**

### 8. Motion Games & Simulations (Experimental)
- Starter gesture reaction mini-game consuming only the Interaction Engine — **V2**
- Interactive STEM spatial simulation prototype — **V2**

# Target Audience

## 1. Primary Personas

### Persona 1: Creative Technologist & Interactive Designer ("Maya")
- **Context:** Experiments with WebGL, generative art, live visuals, and spatial interfaces on a mid-to-high-end laptop (Apple Silicon or modern x64 with integrated/discrete GPU).
- **Goals:** Control particle fields, sketch in mid-air, manipulate GLB prototypes, and record clean visual outputs without buying dedicated tracking hardware.
- **Frustrations:** Most webcam demos are fragile, jittery, neon-themed prototypes with no calibration or export options.
- **Key Modules:** Motion Workspace, Air Canvas, 3D Manipulation Studio, Motion Playground.

### Persona 2: Frontend / HCI Engineer & Researcher ("Diego")
- **Context:** Builds or evaluates browser-based interaction prototypes; cares about latency, false-positive rates, architecture, and privacy.
- **Goals:** Inspect live landmarks, confidence scores, frame timing, and event payloads; configure custom gesture mappings; reuse a clean, MediaPipe-agnostic event bus.
- **Frustrations:** Tightly coupled React demos that run inference inside `useEffect`, leak `ImageBitmap` memory, or send data to external CDNs.
- **Key Modules:** Developer Playground, Gesture Studio, Experience Registry, Synthetic Test Fixtures.

### Persona 3: Everyday User / Presenter / Educator ("Sam")
- **Context:** Uses a standard laptop webcam in varied home or classroom lighting; no coding background.
- **Goals:** Open the app, grant camera permission safely, understand within 15 seconds which gestures work, and enjoy responsive touch-free interaction without lag.
- **Frustrations:** Cryptic camera errors, privacy anxiety, flickering detection, and zero fallback when lighting is poor.
- **Key Modules:** Onboarding, Motion Workspace, Accessibility Mode, Experience Gallery.

## 2. Secondary Persona

### Persona 4: Accessibility-Focused Evaluator ("Elena")
- **Context:** Evaluates alternative input modalities (head orientation, dwell, high-sensitivity single-hand control) alongside standard keyboard/pointer tools.
- **Goals:** Customize activation delays, sensitivity, and target sizes; disable distracting motion; verify that the app remains fully operable without a camera.
- **Frustrations:** Products that claim "full accessibility" while locking basic navigation behind gestures or low-contrast HUD overlays.
- **Key Modules:** Accessibility Mode, Settings & Calibration.

## 3. Environment & Hardware Assumptions

| Tier | Representative Hardware | Expected Conditions |
|---|---|---|
| **Low-End** | Older dual/quad-core laptop, integrated GPU, 8 GB RAM, 720p webcam | Single modality (`HandLandmarker`), throttled resolution (480p), 12–20 inference FPS |
| **Mid-Range** | Modern ultrabook (i5/Ryzen 5, M1/M2), 16 GB RAM, 720p/1080p webcam | Hand or Face+Hand at 20–30 inference FPS, 45–60 render FPS |
| **High-End** | M3/M4 Pro or desktop with discrete GPU, 16–32 GB RAM | Multi-modal (Hand+Face or Hand+Pose) or experimental Holistic at 30+ inference FPS, 60 render FPS |

**Lighting & Framing Assumptions:** Indoor diffuse lighting (≥ 150 lux recommended), user seated 0.5–1.5 m from camera (hand/face) or 1.8–3.0 m (full-body pose). Backlit windows degrade accuracy significantly.

# Product Requirements

Priority notation: **P0** (MVP required), **P1** (V1 core), **P2** (V1.5 enhancement), **P3** (Experimental / future).

## 1. Functional Requirements

| ID | Category | Requirement | Priority |
|---|---|---|---|
| **FR-01** | Camera | Request webcam permission explicitly on user gesture (never automatically on page load). | P0 |
| **FR-02** | Camera | Allow camera device selection, mirroring toggle, and clean stream stop releasing hardware LED. | P0 |
| **FR-03** | Vision | Run `@mediapipe/tasks-vision` `HandLandmarker` (1 or 2 hands) inside a dedicated Web Worker with self-hosted WASM and `.task` assets. | P0 |
| **FR-04** | Vision | Lazy-load `FaceLandmarker` (head orientation, blink, mouth openness) and `PoseLandmarker` (upper/full body) only when an active experience requires them. | P1 |
| **FR-05** | Vision | Offer optional `HolisticLandmarker` experimental preset when hardware capability check passes. | P3 |
| **FR-06** | Gesture Engine | Normalize landmarks relative to hand/body scale and wrist/torso origin for distance invariance. | P0 |
| **FR-07** | Gesture Engine | Smooth continuous landmark positions using a configurable One Euro filter. | P0 |
| **FR-08** | Gesture Engine | Recognize core static hand poses (`open_palm`, `closed_fist`, `index_point`, `pinch`, `peace`) with hysteresis (`enter`/`exit`/`margin`/`debounceMs`). | P0 |
| **FR-09** | Gesture Engine | Recognize dynamic motions (`swipe_left/right/up/down`, `push/pull`, `circle`) and two-hand gestures (`two_hand_spread`, `two_hand_pinch`). | P1 |
| **FR-10** | Interaction | Emit MediaPipe-agnostic typed events (`GESTURE_STARTED`, `GESTURE_UPDATED`, `GESTURE_COMPLETED`, `GESTURE_CANCELLED`, `HAND_DETECTED`, `HAND_LOST`, etc.). | P0 |
| **FR-11** | Workspace | Provide central Motion Workspace with camera preview toggle, skeleton overlay, active gesture indicator, performance readout, and start/stop controls. | P0 |
| **FR-12** | Diagnostics | Provide Developer Playground displaying live landmarks, confidence meters, event log, model state, and inference vs render FPS. | P0 |
| **FR-13** | Experiences | Provide typed `ExperienceRegistry` enabling independent lazy-loaded experiences with clean mount/unmount lifecycle. | P0 |
| **FR-14** | Creative | Air Canvas: air-drawing with finger trajectory, stroke smoothing, brush size/color, undo, clear, local persistence, and PNG export. | P1 |
| **FR-15** | 3D | 3D Manipulation Studio: grab, rotate, translate, scale primitives and locally imported `.glb`/`.gltf` files; material controls. | P1 |
| **FR-16** | Creative | Motion Playground: WebGL particle field reacting to hand position, velocity, and pinch forces. | P2 |
| **FR-17** | Studio | Gesture Studio: create, test, record landmark examples, configure thresholds/cooldowns, and persist custom gesture mappings locally. | P2 |
| **FR-18** | Accessibility | Accessibility Mode: head-tilt navigation, adjustable sensitivity, dwell activation delay (200–2000 ms), reduced motion, larger targets, full keyboard/pointer parity. | P1 |
| **FR-19** | Persistence | Persist settings, mappings, custom gestures, and Air Canvas snapshots locally via LocalStorage / IndexedDB with explicit export and "Delete All Local Data". | P1 |
| **FR-20** | Fallback | Remain navigable and functional (showing clear empty/fallback states) when camera permission is denied or no camera exists. | P0 |

## 2. Non-Functional Requirements

| ID | Category | Target / Constraint | Priority |
|---|---|---|---|
| **NFR-01** | Privacy | Zero outbound network transmission of video frames, images, or landmark data. All inference runs locally. | P0 |
| **NFR-02** | Architecture | Strict frontend-only SPA; zero backend servers, cloud AI APIs, or API keys. | P0 |
| **NFR-03** | Performance | Separate inference FPS and render FPS tracking; zero React re-renders per raw landmark frame. | P0 |
| **NFR-04** | Reliability | Automatic cleanup of `ImageBitmap`, `MediaStreamTrack`, WebGL contexts, and worker listeners on unmount. | P0 |
| **NFR-05** | Accessibility | Meet WCAG 2.2 AA contrast, focus visibility, keyboard navigation, and `prefers-reduced-motion`. | P0 |
| **NFR-06** | Quality | Deterministic unit tests using synthetic/recorded landmark fixtures without requiring a physical webcam. | P0 |
| **NFR-07** | Browser Support | Full support on current Chrome, Edge, Firefox (desktop), and Safari 16.4+ over HTTPS or `localhost`. | P0 |
| **NFR-08** | Security | Strict Content Security Policy (CSP) compatible with self-hosted WASM; safe client-side `.glb`/`.gltf` parsing limits. | P1 |
| **NFR-09** | Offline | Optional service worker caching of static shell, WASM runtime, and `.task` models. | P2 |

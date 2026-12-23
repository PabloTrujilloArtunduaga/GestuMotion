# Technology Comparison

## 1. Computer Vision Runtime

| Criterion | `@mediapipe/tasks-vision` (Recommended) | TensorFlow.js HandPose/MoveNet | OpenCV.js |
|---|---|---|---|
| **Pretrained Hand/Face/Pose** | Best-in-class unified family (`.task` bundles) | Good individual models, fragmented packages | Classical CV only (no modern landmark nets) |
| **WASM + WebGL Performance** | Optimized C++/TFLite pipeline | Good, higher JS glue overhead | Heavy WASM binary (~8 MB+) |
| **License** | Apache-2.0 | Apache-2.0 | Apache-2.0 |
| **Self-Hosting Ease** | Simple (`public/wasm/` + `public/models/`) | Moderate | Moderate |
| **Decision** | **Primary CV runtime** | Optional Phase 5+ fallback if custom NN needed | Rejected |

## 2. Tracking Architecture (Unified vs Modular)

See [COMPUTER_VISION_ARCHITECTURE.md](COMPUTER_VISION_ARCHITECTURE.md) for the full benchmark trade-off matrix between **Option A (`HolisticLandmarker`)** and **Option B (Independent Modules)**. Summary: **Option B (default)** + Option A (experimental opt-in preset).

## 3. 3D Rendering Layer

| Criterion | Raw Three.js | React Three Fiber (R3F) + Drei | Pure 2D Canvas |
|---|---|---|---|
| **Bundle Impact** | Lowest 3D footprint | Small wrapper over Three.js | Zero extra deps |
| **Air Canvas / Skeleton Overlay** | Overkill | Overkill | **Best fit** |
| **3D Studio & GLB Viewer** | Verbose lifecycle boilerplate | Clean declarative scene + `useFrame` escape hatch | Insufficient |
| **Decision** | Use inside isolated helpers if needed | **Lazy-load for 3D Studio & Playground only** | **Use for Workspace overlay & Air Canvas** |

## 4. State Management

| Criterion | React Context + `useState` | Zustand 5.1 (Recommended) | Redux Toolkit |
|---|---|---|---|
| **Boilerplate** | Low | Very low | High |
| **Non-React Read/Write** | Awkward | **`store.getState()` works cleanly** | Possible, verbose |
| **High-Frequency Tracking** | **Unacceptable** (re-renders tree) | Use refs/ring buffer instead; Zustand only for ≤10 Hz UI state | Unacceptable for raw 60 Hz |
| **Bundle Size** | 0 KB | ~1–2 KB gzip | Larger |
| **Decision** | Local component state only | **UI/settings/active-experience store** | Rejected |

## 5. Styling Approach

| Criterion | Vanilla CSS + Custom Properties (Recommended) | Tailwind CSS v4 | CSS-in-JS (Emotion/Styled) |
|---|---|---|---|
| **Design Token Fidelity** | 100% direct CSS variables | Good with `@theme` | Runtime overhead |
| **Runtime Cost** | Zero | Zero | Non-zero (hurts INP) |
| **Anti-Generic Control** | Complete control over Optical Bench look | Risk of drifting to template defaults if careless | Same |
| **Decision** | **CSS Custom Properties + CSS Modules** (zero runtime, exact token fidelity) | Optional only if team prefers | Rejected |

## 6. Testing Stack

| Layer | Choice | Rationale |
|---|---|---|
| **Unit / Engine** | **Vitest** | Native Vite integration, fast synthetic landmark fixture testing |
| **E2E / Browser** | **Playwright** | Headless Chromium camera-mocking (`--use-fake-device-for-media-stream`), keyboard/a11y checks |
| **Accessibility** | `@axe-core/playwright` | Automated WCAG 2.2 AA baseline checks in CI |

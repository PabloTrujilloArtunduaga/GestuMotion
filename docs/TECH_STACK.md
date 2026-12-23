# Tech Stack

All versions reflect live npm registry checks conducted on `2026-12-20`.

## 1. Allowed & Recommended Stack

| Layer | Package / API | Verified Latest | License | Rationale |
|---|---|---|---|---|
| **UI Framework** | `react` / `react-dom` | `19.3.1` | MIT | Mature concurrent shell; isolated from 60 Hz tracking loops |
| **Language** | `typescript` | `7.1.2` (pin compatible TS for Vite/ESLint if needed) | Apache-2.0 | Strict typed event contracts and engine safety |
| **Build Tool** | `vite` | `8.4.4` | MIT | Fast HMR, native ESM Web Worker bundling, static asset copy |
| **Computer Vision** | `@mediapipe/tasks-vision` | `1.5.0` | Apache-2.0 | Unified Hand/Face/Pose/Holistic `.task` runtime + WASM |
| **3D Rendering** | `three` + `@react-three/fiber` | `0.187.0` / `9.8.2` | MIT | Lazy-loaded only for 3D Studio & Motion Playground |
| **UI State** | `zustand` | `5.1.0` | MIT | Lightweight (~1–2 KB gzip) store for ≤10 Hz UI state & settings |
| **Styling** | CSS Custom Properties + Modules | Native | — | Zero runtime overhead, exact Optical Bench token fidelity |
| **Threading** | Web Workers + `OffscreenCanvas` | Web Standard | — | Offload inference from main thread |
| **Persistence** | `localStorage` + `IndexedDB` | Web Standard | — | Strictly local persistence |
| **Unit Testing** | `vitest` | Latest compatible | MIT | Fast pure-TS gesture engine & fixture tests |
| **E2E / A11y** | `playwright` + `@axe-core/playwright` | Latest compatible | Apache-2.0 | Automated camera-mocked flows + WCAG 2.2 AA |

## 2. Explicitly Forbidden Dependencies
- Custom backend servers (Node/Express/NestJS/Fastify/Python APIs).
- Cloud computer vision or AI inference APIs / SDKs.
- Browser-exposed API keys or auth servers.
- External databases or telemetry SDKs capturing movement/biometric data.
- Heavy monolithic ML frameworks (e.g., TensorFlow.js) unless empirically justified in Phase 5+.
- Runtime CSS-in-JS libraries causing main-thread style recalculation overhead.

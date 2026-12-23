# Competitive Analysis

All six reference repositories were directly inspected via the GitHub API, source trees, `package.json`, `LICENSE`, and key implementation files (April–December 2026 snapshots). Claims below reflect verified code rather than README badges alone.

---

## 1. Detailed Project Evaluations

### 1.1 GestureLab (`PsReader/GestureLab`)
- **Main Purpose:** Real-time two-hand tracking sandbox controlling a central shader-driven 3D sphere/halo.
- **Verified Tech Stack:** React 18.3, TypeScript 5.7, Vite 5.4, `@mediapipe/tasks-vision ^0.10.35`, Three.js `0.167`, `@react-three/fiber ^8.6`, `@react-three/drei ^9.7`, GSAP `3.2`.
- **CV & Architecture:** Uses a **Web Worker** (`src/workers/handTracker.worker.ts`) running `HandLandmarker` (`numHands: 2`, `delegate: "GPU"`). **Important finding:** Loads WASM from `cdn.jsdelivr.net` and model from `storage.googleapis.com` at runtime—requiring internet access on first run and introducing third-party CDN coupling.
- **Gesture Mechanism:** Asymmetric two-hand role split (1–4 fingers on selector hand picks mode; manipulator hand moves/pinches/scales/rotates).
- **Accessibility / Privacy:** Local inference; no keyboard/pointer fallback documented; no offline model bundling.
- **Strengths:** Clean worker offloading, custom GLSL shader registry, error boundary, onboarding overlay, two-hand mode separation.
- **Weaknesses / Missing:** Single experience only; no face/pose; no custom gesture studio; no tests visible; CDN-dependent model loading.
- **License Risk:** **No `LICENSE` file (`license: None`)** — all rights reserved by default. Do **not** copy code.
- **Status:** 2 stars, 1 fork, pushed `2026-10-06`.

### 1.2 Open Source Hands (`abouchedidxcode/open-source-hands`)
- **Main Purpose:** Reusable browser hand-gesture engine and playbook for webcam-based browser games.
- **Verified Tech Stack:** TypeScript (`^7.0.2`), Vite `8.3.4`, `@mediapipe/tasks-vision 1.1.0`, Vitest `5.0.4`, Playwright `1.64.0` (zero runtime framework dependencies in `src/kit/`).
- **CV & Architecture:** Self-hosts WASM (`scripts/copy-mediapipe.mjs` → `public/wasm/`) and model (`public/models/hand_landmarker.task`). Includes `THIRD_PARTY_NOTICES.md` and Apache-2.0 text for MediaPipe.
- **Gesture Mechanism:** Most mature recognition engine of the six: `src/kit/oneEuro.ts` (One Euro filter), `features.ts`, `poses.ts` (20 poses), `motions.ts` (16 dynamic motions), `engine.ts` with explicit hysteresis (`enter: 0.62`, `exit: 0.42`, `margin: 0.08`, `debounceMs: 70`), `twoHand` gestures, and `synthetic.ts` for deterministic testing!
- **Accessibility / Privacy:** 100% local including self-hosted models; strong privacy model. Primarily game/hand focused (no face/pose, no WCAG accessibility mode).
- **Strengths:** Dependency-free engine, One Euro smoothing, hysteresis, self-hosted assets, unit tests (Vitest) + E2E (Playwright), clean licensing.
- **Weaknesses / Missing:** Hand-only (no face/head or full-body pose); no 3D Manipulation Studio or Air Canvas; no React platform shell or visual design system.
- **License Risk:** **MIT License** (verified `LICENSE` file) + proper third-party MediaPipe notices. Safe for conceptual reference and attribution-compliant reuse if ever desired.
- **Status:** 238 stars, 35 forks, pushed `2026-11-03`.

### 1.3 AI Gesture Controller (`akulkarni9/ai-gesture-controller`)
- **Main Purpose:** Minimal webcam demo rotating/zooming a Three.js Torus Knot via hand landmarks.
- **Verified Tech Stack:** React 19.1, TypeScript 5.8, Vite 7.1, Tailwind CSS v4, Three.js `0.179`, `@mediapipe/tasks-vision ^0.10.22-rc`.
- **CV & Architecture:** Direct React + Three.js + `HandLandmarker` (index finger #8 rotates, thumb-index pinch zooms).
- **Accessibility / Privacy:** Client-side inference; minimal fallback UX.
- **Strengths:** Modern React 19 + Vite 7 baseline; simple, readable example.
- **Weaknesses / Missing:** Single toy object; no worker offloading; no reusable gesture engine, smoothing pipeline, or multi-experience architecture; no face/pose; no automated tests.
- **License Risk:** **MIT License** (verified `LICENSE`).
- **Status:** 0 stars, 0 forks, pushed `2025-08-31`.

### 1.4 Hand-Tracked 3D Object Picker (`rnnh-code/object-pick-with-hands`)
- **Main Purpose:** Vanilla JS browser demo of pinch-to-grab, move, and throw 3D objects with physics.
- **Verified Tech Stack:** Vanilla JavaScript, HTML5, CSS3, Three.js, MediaPipe Hands (no `package.json` build pipeline).
- **CV & Architecture:** Lightweight static script pairing pinch proximity with object grab/release velocity.
- **Strengths:** Demonstrates intuitive grab/throw physics feedback.
- **Weaknesses / Missing:** No TypeScript, no build tooling, no modular engine, no smoothing/hysteresis configuration, no tests, no accessibility/fallback.
- **License Risk:** **No `LICENSE` file (`license: None`)** — do **not** copy code.
- **Status:** 0 stars, 0 forks, pushed `2025-12-04`.

### 1.5 Gesture3D Studio (`amerob/gesture-3d-studio`)
- **Main Purpose:** Interactive GLB/GLTF 3D model viewer controlled with hand gestures and customizable PBR materials/HDR environments.
- **Verified Tech Stack:** React 19.2, TypeScript 5.8, Vite 6.2, Three.js `0.182`, `@react-three/fiber ^9.4`, `@react-three/drei ^10.7`, `@mediapipe/tasks-vision ^0.10.22-rc`, `lucide-react`.
- **CV & Architecture:** Separates `HandManager.tsx` from `SceneContainer.tsx` and `InteractiveModel.tsx`. Supports pinch rotate, fist scale, drag-and-drop `.glb`/`.gltf`, material sliders (color, roughness, metalness), HDR environment presets.
- **Strengths:** Compelling 3D studio workflow (GLB import + PBR customization) that directly informs GestuMotion's 3D Manipulation Studio.
- **Weaknesses / Missing:** No reusable gesture engine; no worker; no face/pose; no Gesture Studio; no diagnostics or tests; **README badge discrepancy:** README displays an MIT badge, yet the repo has **no `LICENSE` file (`license: None`)**.
- **License Risk:** **Ambiguous / No `LICENSE` file** — treat as all-rights-reserved; do **not** copy code.
- **Status:** 21 stars, 0 forks, pushed `2026-04-07`.

### 1.6 Gesture Particles (`Krishna71340/Gesture-Particles`)
- **Main Purpose:** Single-page cyberpunk-themed WebGL particle swarm morphing between parametric shapes via hand poses.
- **Verified Tech Stack:** Vanilla JavaScript (ES6 modules), HTML5, CSS3, Three.js, MediaPipe Hands (no `package.json`).
- **CV & Architecture:** Maps open palm/fist/peace/love sign to shape morphs (sphere, saturn, flower, heart) with pinch zoom and hand rotation. Includes "self-healing camera" logic to recover from frozen streams.
- **Strengths:** Good visual payoff; camera freeze recovery idea is worth evaluating.
- **Weaknesses / Missing:** No TypeScript, no worker, no modular architecture, no hysteresis/cooldowns, cyberpunk aesthetic clashes with GestuMotion's Optical Bench direction, no tests.
- **License Risk:** **No `LICENSE` file (`license: None`)** — do **not** copy code.
- **Status:** 1 star, 1 fork, pushed `2026-02-02`.

---

## 2. Comparison Matrix

| Dimension | GestureLab | Open Source Hands | AI Gesture Controller | Object Pick w/ Hands | Gesture3D Studio | Gesture Particles | **GestuMotion (Planned)** |
|---|---|---|---|---|---|---|---|
| **License (Verified)** | None | **MIT** | **MIT** | None | Badge says MIT, **no file** | None | TBD (recommend MIT) |
| **Stack** | React 18 + R3F + TS | Pure TS + Vite 8 | React 19 + Three + TS | Vanilla JS | React 19 + R3F + TS | Vanilla JS + Three | React 19 + TS + Vite 8 + Three |
| **CV Model Package** | Tasks Vision 0.10.35 | Tasks Vision 1.1.0 | Tasks Vision 0.10.22-rc | MediaPipe Hands | Tasks Vision 0.10.22-rc | MediaPipe Hands | Tasks Vision 1.5.0+ |
| **Self-Hosted Models** | No (CDN) | **Yes** | No | No | No | No | **Yes (default)** |
| **Web Worker** | **Yes** | No (main thread option) | No | No | No | No | **Yes (default)** |
| **Modalities** | Hand (2) | Hand (2) | Hand (1) | Hand (1–2) | Hand (1) | Hand (1) | **Hand + Face + Pose (modular)** |
| **Smoothing / Hysteresis** | Basic | **One Euro + Hysteresis** | Minimal | Minimal | Minimal | Lerp | **One Euro + Hysteresis + Cooldown** |
| **Multi-Experience Platform** | No | Kit + Games | No | No | No | No | **Yes (`ExperienceRegistry`)** |
| **Custom Gesture Studio** | No | Lab visualizer | No | No | No | No | **Yes (local-first)** |
| **Accessibility / Fallback** | No | No | No | No | No | No | **WCAG 2.2 AA + Keyboard/Head** |
| **Automated Tests** | No | **Vitest + Playwright** | No | No | No | No | **Vitest (synthetic) + Playwright** |
| **GLB / PBR Studio** | No | No | No | No | **Yes** | No | **Yes (V1/V1.5)** |

---

## 3. Ecosystem Findings & GestuMotion Differentiation

- **Already Common (Commoditized):** Basic webcam preview, 21-point hand skeleton rendering, pinch-to-zoom/rotate a single 3D mesh, shape-morphing particle demos.
- **Poorly Implemented Across Ecosystem:**
  1. Runtime **self-hosting** of WASM/models (most rely on jsDelivr/GCS CDNs despite claiming "100% private/local").
  2. **Multi-modal modularity** (virtually all are hand-only; none cleanly integrate lazy-loaded Face + Pose + Hand).
  3. **Accessibility & non-camera parity** (keyboard/pointer fallbacks and WCAG 2.2 AA compliance are absent).
  4. **Clear licensing & automated synthetic testing** (only `open-source-hands` ships real tests and proper third-party notices).
  5. **Distinctive, calm visual identity** (most default to neon/cyberpunk/generic dark glass aesthetics).
- **GestuMotion's Exact Differentiators:** Not a claim of "better AI accuracy" (everyone uses Google's MediaPipe weights), but superior **software engineering**: (1) self-hosted privacy-first asset pipeline, (2) Web Worker + zero-React-rerender architecture, (3) MediaPipe-agnostic Interaction Engine, (4) multi-modal lazy-loaded modules (Hand/Face/Pose), (5) local-first Gesture Studio, and (6) WCAG 2.2 AA inclusive design in a distinctive *Optical Bench* UI.

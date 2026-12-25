# GestuMotion

**Move Naturally. Interact Digitally.**

GestuMotion is a modular, frontend-only web platform that transforms natural human movements—hands, face/head orientation, and full-body posture—into configurable digital commands using real-time, locally executed computer vision.

> **Project Stage:** V1 release — Phases 0–7 complete (foundation, gesture engine, Face & Pose, creative experiences, Gesture Studio, Accessibility Mode & quality tuning, production readiness)  
> **Implementation Status:** Running SPA with self-hosted hand tracking in a Web Worker, Motion Workspace, Developer Playground, Settings, Air Canvas, 3D Manipulation Studio, Motion Playground, Gesture Studio, Accessibility Mode, the Experience Gallery, CSP-hardened static output, and an optional offline cache. See [`docs/ROADMAP.md`](docs/ROADMAP.md) for the completed roadmap.

## Development

```bash
npm install
npm run assets -- --all   # copy self-hosted WASM + download the hand/face/pose models
npm run fixtures          # optional: regenerate synthetic gesture fixtures
npm run dev               # start the local dev server
npm run build             # type-check + production build
npm test                  # unit tests (no webcam needed)
npm run lint              # architecture boundary checks
```

Optional browser tests (headless Chromium; no physical webcam needed). Start the preview server first:

```bash
npm run build && npm run preview -- --port 4173 --strictPort
npm run test:smoke -- http://localhost:4173       # end-to-end smoke flows (phases 1–6)
npm run test:a11y -- http://localhost:4173        # axe WCAG 2.2 AA scans + keyboard-only flow
npm run test:visual -- http://localhost:4173      # responsive screenshots + overflow checks
npm run test:soak -- http://localhost:4173        # 10-minute synthetic memory soak
npm run test:production -- http://localhost:4173  # headers, CSP + WASM, offline cache, cleanup
```

## Build & Deploy

GestuMotion is a static single-page app with no backend. Self-hosted WASM and model files are not stored in git; generate them before the first build:

```bash
npm install
npm run assets -- --all   # copy WASM + download the hand/face/pose models into public/
npm run build             # type-check, Vite production build, post-build manifest + map check
npm run preview -- --port 4173 --strictPort   # try the production build locally
```

The deployable output is the `dist/` folder. Serve it over HTTPS (`getUserMedia` needs a secure context):

- **Netlify / Cloudflare Pages:** publish `dist`. `public/_headers` is copied to `dist/_headers` and sets the CSP, security headers, and cache rules (hashed `/assets/*` are immutable; `/sw.js`, `/sw-manifest.json`, and `/index.html` are `no-cache`).
- **Vercel:** import the repository. `vercel.json` sets the build command, the `dist` output directory, the same CSP and security headers, and cache rules.
- **GitHub Pages / other static hosts:** publish `dist`. Hosts that cannot set custom headers still get the CSP from the meta tag injected into `dist/index.html` (it covers every directive except `frame-ancestors`). Add the `_headers` values in your server or proxy when you can.
- **Any static server:** serve `dist` with the headers listed in `public/_headers`.

Build checks in `scripts/postbuild.mjs`:

- The build fails when `dist/` contains `.map` source maps or lacks the CSP meta tag, `sw.js`, or `assets/`.
- `dist/sw-manifest.json` lists every file the optional offline cache downloads.

Run the production checks against `npm run preview`:

```bash
npm run test:production -- http://localhost:4173   # headers, CSP + WASM, offline launch, cleanup
```

**Offline use (optional):** open **Settings → Privacy & Local Data → Offline cache** and turn it on. The service worker caches the app shell, self-hosted WASM, and models (54 files, ~46 MB) only from this origin. After that, GestuMotion opens and runs without a network. Turning the cache off or using **Delete All Local Data** removes the worker and its caches. Camera frames and landmarks are never cached.

**Security headers:** the CSP is `default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' blob: data:`; `font-src 'self' data:`; `media-src 'self' blob:`; `connect-src 'self' data:`; `worker-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'none'`; `frame-ancestors 'none'`. The policy also sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, and HSTS on HTTPS hosts.

## Core Principles

- **Natural Interaction:** Turn everyday hand, head, and body movements into reliable digital actions.
- **Local Intelligence:** All camera capture and model inference execute in the browser via MediaPipe Tasks Vision and WebAssembly/WebGL. No backend or external AI API is required.
- **Privacy by Default:** Camera frames never leave the device. No biometrics or user identification.
- **Modular Experiences:** Independent creative, 3D, accessibility, and diagnostic modules powered by a shared gesture and interaction engine.
- **Performance First:** High-frequency landmark streams stay off the React render path inside dedicated workers and ring buffers.
- **Accessible by Design:** WCAG 2.2 AA target with keyboard and pointer alternatives so gestures are never the sole input method.

## Implemented So Far

- **Phase 1 Foundation:** React 19 + TypeScript + Vite shell, Optical Bench tokens and UI primitives, explicit camera lifecycle (`CameraManager`), `HandLandmarker` in a Web Worker with single-slot backpressure and GPU → CPU fallback, 10 Hz HUD / 4 Hz telemetry snapshots, canvas preview + skeleton overlay, No-Camera fallback, Developer Playground, Settings.
- **Phase 2 Gesture & Interaction Engine:** pure-TS pipeline (normalization, One Euro smoothing, features, 7 static poses) plus dynamic motions (swipe left/right/up/down, circle CW/CCW, push/pull, two-hand spread/pinch), hysteresis/debounce/cooldown state machines, a typed Interaction Event Bus, `ActionMapper` with conflict detection, and deterministic synthetic landmark fixtures with unit/integration tests. The Developer Playground adds a hysteresis sparkline and fixture playback without a camera.
- **Phase 3 Face & Body Interaction:** lazy `FaceLandmarker` and Pose Lite models load in the Web Worker only when the Face/Pose toggles turn on, and close after 30 s idle (or immediately when turned off). Head pose (yaw/pitch/roll from the facial transformation matrix) uses a 1.5 s neutral calibration with configurable dead zones, plus blink and mouth-open signals; the body tracker scores arm raise and shoulder inclination and cancels gestures when visibility drops. Multi-modal combinators (tilt + pinch, raised arm + open palm) are declarative in `src/gesture/combinators.ts`. Workspace has Face/Pose modality toggles; Settings has the head calibration flow; fixtures cover head dead-zone and pose visibility-drop cases.
- **Phase 4 Creative & Spatial Experiences:** the Experience Gallery lists lazy-loaded modules from the typed registry. **Air Canvas** draws smoothed Catmull-Rom strokes with pinch + index finger (or pointer), with brush color/size/opacity, undo/redo, clear, keyboard shortcuts, and local PNG export. **3D Manipulation Studio** lazy-loads R3F + Three.js: pinch grabs and rotates the object with inertia, two hands scale it, and pointer orbit, arrow keys, `+`/`-`, `R` reset, material sliders, lighting presets, and safe local `.glb`/`.gltf` import (≤ 20 MB, embedded data only) complete the controls; transforms are kept on tracking loss. **Motion Playground** renders an instanced particle field (500–1200 particles by device tier) that reacts to hand position, speed, and pinch, with morph targets, pause, pointer fallback, and PNG capture. WebGL resources are disposed on unmount.
- **Phase 5 Personalization & Extensibility:** local persistence lives in `src/storage/` — preferences in `localStorage` (`gestumotion:prefs:v1`) and rules, landmark-only recordings, and action mappings in IndexedDB (`gestumotion-db` v1) with schema versioning and migration. If IndexedDB or `localStorage` is blocked or full (quota error), the app switches to in-memory storage for the session and shows a notice. **Gesture Studio** (in the Experience Gallery) has a live test viewfinder with enter/exit thresholds and a score sparkline, a rule editor, a 5 s idle false-positive check, a 5 s landmark-only recorder (normalized hand landmarks only — no video or images), a conflict-checked gesture-to-action mapping table, and JSON import/export. Added mappings are loaded into the runtime `ActionMapper`, so bound actions fire `ACTION_TRIGGERED` events and work in Air Canvas, 3D Studio, and Motion Playground. **Settings → Privacy & Local Data** shows storage usage, exports and imports configuration JSON with strict validation, and has a two-step **Delete All Local Data** action that wipes preferences and IndexedDB.
- **Phase 6 Accessibility & Quality:** **Accessibility Mode** (in the Experience Gallery) turns on enlarged controls (≥ 44 px), stronger focus rings, and dwell activation with a linear ring for a configurable 200–2000 ms delay. A global accessibility layer lets a pointer, a calibrated head cursor, or the index fingertip hover a control and activate it by dwell; manual clicks require a small move before dwell re-arms. Head and hand navigation use calibrated head yaw/pitch from the Face model, with a pure-TS cursor mapper and dwell state machine. Reduced motion honors `prefers-reduced-motion` and the explicit toggle. **Adaptive quality** starts from a device-tier profile (capture size, inference rate cap, Pose cadence), tracks a rolling median of inference time, and steps down automatically when inference stays slower than 65 ms for two 30-frame windows; a non-blocking notice appears in the Workspace and Settings shows the current level. Responsive QA fixes stack the mobile top bar, collapse the inspector on narrow screens, and stack settings rows. The muted text token was raised to `#858D9B` for WCAG AA contrast (≥ 4.5:1 on canvas and surface). Automated checks: `@axe-core/playwright` WCAG 2.2 AA scans pass across all views, keyboard-only E2E passes, and the 10-minute synthetic soak test checks heap growth while cycling lazy experiences.
- **Phase 7 Production Readiness:** strict Content-Security-Policy and security headers in the preview server, `public/_headers`, and `vercel.json`, plus a build-only CSP meta tag for hosts without header rules. `scripts/postbuild.mjs` blocks source maps and writes the offline manifest. The optional Service Worker offline cache (`public/sw.js`, `src/offline/offlineCache.ts`) is off by default, turns on from Settings, caches the shell, WASM, and models for offline launch, and is removed when switched off or when Delete All Local Data runs. `npm audit` reports 0 vulnerabilities; Lighthouse scores 100 in Performance, Accessibility, Best Practices, and SEO on the landing build; `npm run test:production` verifies headers, CSP + self-hosted WASM, offline launch, and cleanup. `THIRD_PARTY_NOTICES.md`, `docs/PRIVACY_SECURITY.md`, and deploy instructions were updated.
- **Assets:** self-hosted WASM runtime and model weights served from the app's own origin; zero external runtime requests. The worker also blocks any non-same-origin `fetch`, including the MediaPipe bundle's optional usage logger.
- **Distinctive Visual Identity:** Optical Bench aesthetic inspired by motion capture labs and precision optical instruments.

## Planned Stack

- React 19, TypeScript, Vite 8
- `@mediapipe/tasks-vision` (self-hosted WASM and `.task` models)
- Three.js / React Three Fiber (for 3D Manipulation & Motion Playground)
- Web Workers, `OffscreenCanvas`, `ImageBitmap`, WebGL2 (with WebGPU progressive enhancement)
- IndexedDB & LocalStorage (strictly local persistence)

## Documentation Map

Start with the [Documentation Index](docs/README.md) to navigate all product, research, architecture, design, engineering, and roadmap specifications:

- **Product:** [Vision](docs/PROJECT_VISION.md) · [Problem Statement](docs/PROBLEM_STATEMENT.md) · [Target Audience](docs/TARGET_AUDIENCE.md) · [Requirements](docs/PRODUCT_REQUIREMENTS.md) · [Feature Catalog](docs/FEATURE_CATALOG.md) · [Use Cases](docs/USE_CASES.md)
- **Research:** [Competitive Analysis](docs/COMPETITIVE_ANALYSIS.md) · [Technical Research](docs/TECHNICAL_RESEARCH.md) · [Technology Comparison](docs/TECHNOLOGY_COMPARISON.md) · [References](docs/REFERENCES.md)
- **Architecture:** [System](docs/SYSTEM_ARCHITECTURE.md) · [Frontend](docs/FRONTEND_ARCHITECTURE.md) · [Computer Vision](docs/COMPUTER_VISION_ARCHITECTURE.md) · [Data Flow](docs/DATA_FLOW.md) · [Gesture Engine](docs/GESTURE_ENGINE.md) · [Interaction Engine](docs/INTERACTION_ENGINE.md) · [Experience System](docs/EXPERIENCE_PLUGIN_SYSTEM.md) · [Local Storage](docs/LOCAL_STORAGE_ARCHITECTURE.md)
- **Design:** [Direction](docs/DESIGN_DIRECTION.md) · [Design System](docs/DESIGN_SYSTEM.md) · [UI/UX Spec](docs/UI_UX_SPECIFICATION.md) · [User Flows](docs/USER_FLOWS.md) · [Components](docs/COMPONENT_SPECIFICATION.md) · [Motion Design](docs/MOTION_DESIGN.md) · [Frontend Skills Guide](docs/FRONTEND_SKILLS_GUIDE.md)
- **Engineering:** [Tech Stack](docs/TECH_STACK.md) · [Performance](docs/PERFORMANCE_STRATEGY.md) · [Accessibility](docs/ACCESSIBILITY.md) · [Privacy & Security](docs/PRIVACY_SECURITY.md) · [Testing](docs/TESTING_STRATEGY.md) · [Browser Compatibility](docs/BROWSER_COMPATIBILITY.md) · [Risks & Limitations](docs/RISKS_AND_LIMITATIONS.md) · [ADRs](docs/ARCHITECTURE_DECISIONS.md)
- **Planning:** [Roadmap](docs/ROADMAP.md) · [Implementation Plan](docs/IMPLEMENTATION_PLAN.md) · [Acceptance Criteria](docs/ACCEPTANCE_CRITERIA.md) · [Glossary](docs/GLOSSARY.md)

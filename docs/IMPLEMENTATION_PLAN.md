# Implementation Plan

Actionable breakdown for the future implementation phase (begins **only** after documentation review and approval).

## Phase 1 — Application Foundation
- **Goals:** Runnable Optical Bench shell, self-hosted `HandLandmarker` in Web Worker, clean Camera lifecycle, Developer Playground baseline.
- **Tasks:**
  1. Initialize Vite 8 + React 19 + TypeScript (strict) + ESLint (`no-restricted-imports` enforcing architecture boundaries).
  2. Add self-host copy script for `@mediapipe/tasks-vision` WASM (`public/wasm/`) and `hand_landmarker.task` (`public/models/`) + `THIRD_PARTY_NOTICES.md`.
  3. Implement CSS tokens (`src/styles/tokens.css`, `motion.css`) and core UI primitives (`Button`, `TallyIndicator`, `TelemetryBar`, `InspectorRail`).
  4. Build `src/camera/cameraManager.ts` (explicit permission, device selector, mirror toggle, clean track stop, `track.onended`).
  5. Build `src/vision/vision.worker.ts` + `workerClient.ts` (`OffscreenCanvas`, `ImageBitmap` zero-copy transfer, `frame.close()`, single-slot backpressure, CPU fallback).
  6. Build Motion Workspace (canvas skeleton overlay, No-Camera fallback) and basic Developer Playground.
- **Dependencies:** Phase 0 docs approved.
- **Deliverables:** Running SPA with live hand tracking, separate inference/render FPS readout, zero React re-renders per frame.
- **Risks:** Safari `OffscreenCanvas` WebGL quirks → test fallback early.
- **Testing:** Worker backpressure unit tests, camera-denied Playwright E2E.

## Phase 2 — Gesture & Interaction Engine
- **Goals:** Reusable, MediaPipe-agnostic gesture pipeline.
- **Tasks:**
  1. Implement `normalize.ts`, `oneEuro.ts`, `features.ts`, `poses.ts`, `motions.ts`, `stateMachine.ts` inside `src/gesture/`.
  2. Create synthetic landmark JSON fixtures in `src/gesture/__fixtures__/`.
  3. Implement `src/interaction/events.ts`, `eventBus.ts`, and `actionMapper.ts`.
  4. Connect throttled (≤ 10 Hz) HUD snapshot adapter to Zustand.
  5. Upgrade Developer Playground with hysteresis sparkline, event log, and fixture playback.
- **Deliverables:** Fully unit-tested Gesture & Interaction Engine with zero DOM/React/MediaPipe imports.
- **Testing:** Vitest suite covering jitter, hysteresis, tracking-loss cancellation, two-hand spread.

## Phase 3 — Face & Body Interaction
- **Goals:** Modular lazy-loaded multimodal tracking.
- **Tasks:**
  1. Add `FaceLandmarker` (head yaw/pitch/roll calibration, blink, mouth open) and `PoseLandmarker` Lite (arm raise, shoulder inclination) to worker model manager with `.close()` idle unloading.
  2. Add multi-modal combinators to Gesture Engine.
  3. Build neutral-pose head calibration flow.
- **Testing:** Fixture tests for head dead-zone & pose visibility drop.

## Phase 4 — Creative & Spatial Experiences
- **Goals:** Prove `ExperienceRegistry` with independent lazy-loaded apps.
- **Tasks:**
  1. Build **Air Canvas** (2D Canvas, Catmull-Rom smoothing, undo/redo, PNG export, pointer fallback).
  2. Build **3D Manipulation Studio** (lazy R3F + Three.js, pinch grab, quaternion rotate, two-hand scale, material sliders, safe `.glb`/`.gltf` drop).
  3. Build **Motion Playground** (instanced particle field reacting to hand velocity/pinch).
- **Testing:** WebGL disposal check, experience switch leak test, pointer parity E2E.

## Phase 5 — Personalization & Extensibility
- **Goals:** Local-first Gesture Studio & persistence.
- **Tasks:**
  1. Implement `src/storage/` (`localStorage` + `IndexedDB` v1 + migration + Delete All Data).
  2. Build Gesture Studio (rule editor, landmark-only sequence recorder, idle false-positive checker, conflict-checked mapping table, JSON import/export).
- **Testing:** IndexedDB round-trip & quota-exceeded fallback tests.

## Phase 6 — Accessibility & Quality
- **Goals:** WCAG 2.2 AA & cross-device stability.
- **Tasks:**
  1. Complete Accessibility Mode (head navigation, dwell ring 200–2000 ms, enlarged targets, reduced motion).
  2. Invoke `accessibility`, `improve-animations`, `find-animation-opportunities`, and `performance` skills.
  3. Run responsive visual QA and low-end device adaptive quality tuning.
- **Testing:** `@axe-core/playwright`, keyboard-only E2E suite, 10-min synthetic memory soak.

## Phase 7 — Production Readiness
- **Goals:** Safe, fast, privacy-verified static deployment.
- **Tasks:**
  1. Run `web-quality-audit` & `best-practices`.
  2. Add CSP headers, optional Service Worker offline cache, `npm audit`, final privacy review.
  3. Update root README with live build/deploy instructions.

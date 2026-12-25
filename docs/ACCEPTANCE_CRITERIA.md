# Acceptance Criteria

Concrete, verifiable exit gates for GestuMotion releases.

## MVP Exit Gates (End of Phase 2)
- [ ] Zero backend dependencies; zero runtime requests to external CDNs for WASM/models (self-hosted under `public/`).
- [ ] Camera permission requested **only** after explicit user click; stopping camera releases hardware LED immediately.
- [ ] `HandLandmarker` runs inside Web Worker with `ImageBitmap` transfer and verified `frame.close()` cleanup.
- [ ] Zero React re-renders per raw landmark frame (verified via React Profiler); HUD updates throttled ≤ 10 Hz.
- [ ] Core poses (`open_palm`, `closed_fist`, `index_point`, `pinch`, `peace`) achieve ≥ 92% accuracy on synthetic fixtures with zero flicker across `jittery_pinch_noise.json`.
- [ ] Tracking loss emits `GESTURE_CANCELLED` (never accidental `COMPLETED`).
- [ ] `src/gesture/` has zero imports from `react`, `three`, `@mediapipe/tasks-vision`, or DOM APIs.
- [ ] Camera-denied path cleanly enters No-Camera / Keyboard Mode with zero console errors.
- [ ] All Vitest unit tests and baseline Playwright E2E tests pass in CI without a physical webcam.

## V1 Exit Gates (End of Phase 6)
- [ ] Lazy `FaceLandmarker` and `PoseLandmarker` load on demand and unload cleanly when unused.
- [ ] Air Canvas, 3D Manipulation Studio (incl. safe `.glb` import), and Motion Playground switch cleanly with zero WebGL/memory leaks over 10 consecutive mounts/unmounts.
- [ ] Gesture Studio persists custom rules, mappings, and landmark-only recordings in IndexedDB; **Delete All Local Data** wipes everything cleanly.
- [ ] Zero outbound network requests containing video frames or landmarks (verified via Playwright network interception).
- [ ] WCAG 2.2 AA baseline passes `@axe-core/playwright` across all core views; 100% keyboard operability confirmed.
- [ ] Performance meets tiered targets: ≥ 20 inference FPS & ≥ 45 render FPS on mid-range reference laptop (Hand mode).
- [ ] Visual review passes *Optical Bench* anti-generic checklist (`DESIGN_DIRECTION.md`).

## Production Exit Gates (End of Phase 7)
- [x] CSP headers verified compatible with self-hosted WASM; `npm audit` clean of high/critical issues. (Verified by `npm run test:production` and `npm audit`: 0 vulnerabilities.)
- [x] Optional Service Worker caches shell + models cleanly for offline launch. (Verified by `npm run test:production`: 54 files cached, offline reload and Workspace launch pass.)
- [x] `THIRD_PARTY_NOTICES.md` includes MediaPipe Apache-2.0 attribution; zero code copied from unlicensed reference repos.

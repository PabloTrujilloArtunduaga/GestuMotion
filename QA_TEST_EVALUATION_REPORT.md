# GestuMotion QA Test & Evaluation Report

**Assessment date:** 2026-12-24  
**Scope:** Read-only source review and automated validation. No application code, configuration, or tests were modified.  
**Overall result:** **Not release-ready.** Core unit and most browser behavior checks are healthy, but the production build gate and lint gate currently fail.

## Executive summary

The implementation shows strong coverage of the primary interaction flows. All 133 unit tests pass, the full accessibility suite passes, and the smoke test successfully exercised camera-denied fallback, fake-camera hand tracking, on-demand Face/Pose loading, creative experiences, WebGL disposal, local persistence, and export paths before a test-script selector failure stopped the run.

However, `npm run build` exits unsuccessfully in its post-build validation. This prevents a verified production artifact from being produced. ESLint also exits with an error. These gates should be corrected before interpreting the application as production-ready.

| Severity | Count | Meaning |
|---|---:|---|
| Blocker | 1 | Prevents a successful production build |
| High | 1 | Prevents the required lint/quality gate |
| Medium | 1 | Automated smoke coverage is brittle and stops before later assertions |
| Verification gaps | 3 | Important checks were unavailable or interrupted, not confirmed defects |

## Findings

### B-01 — Production build always fails in post-build validation

**Severity:** Blocker  
**Status:** Reproduced  
**Location:** `scripts/postbuild.mjs:14`, `scripts/postbuild.mjs:34-43`

`EXCLUDE` removes `sw.js` from the generated `manifest`, but the subsequent required-output loop requires that same manifest to contain `sw.js`. Therefore, the condition cannot be satisfied even when Vite correctly copies `public/sw.js` to `dist/sw.js`.

**Evidence**

```js
const EXCLUDE = new Set(["sw.js", "sw-manifest.json", "_headers"]);
// ...
const manifest = files.filter(/* excludes sw.js */);
// ...
for (const required of ["index.html", "sw.js", "assets"]) {
  if (!manifest.some(/* required must be in manifest */)) process.exit(1);
}
```

**Reproduction**

```bash
npm run build
```

**Observed result:** Vite compiles successfully, then `node scripts/postbuild.mjs` exits with `Missing expected build output: sw.js`.

**Impact:** Static deployment artifact validation fails, `sw-manifest.json` is not produced, and the opt-in offline-cache feature cannot be release-validated.

**Recommended resolution direction:** Validate required emitted files against `files` before exclusions, or stop excluding `sw.js` from the data set used for the required-file assertion while keeping it excluded from the precache manifest if that is intentional. Add a focused automated test for the post-build manifest rules.

### H-01 — ESLint gate fails

**Severity:** High  
**Status:** Reproduced  
**Location:** `src/offline/offlineCache.ts:255`

`hadWorker` is initialized to `false`, then assigned in both the `try` and `catch` paths before its value is used. ESLint flags the initial assignment as useless.

**Reproduction**

```bash
npm run lint
```

**Observed result:** `no-useless-assignment` reports one error and exits with status 1.

**Impact:** The documented architecture/quality gate is red. CI configured to require lint will fail.

**Recommended resolution direction:** Simplify the variable assignment/control flow, then add the lint command to the pre-merge gate.

### M-01 — Smoke test is brittle after Settings gained a second stacked control

**Severity:** Medium (test reliability)  
**Status:** Reproduced  
**Location:** `scripts/smoke-test.mjs:579`

The test waits for the intended storage-usage control using a text filter, but then reads `.settings__control--stack` without the filter. Settings now contains two matching elements (storage usage and offline-cache status), so Playwright strict mode aborts the smoke test.

**Observed failure**

```text
strict mode violation: locator('.settings__control--stack') resolved to 2 elements
```

**What passed before the abort:** Phase 1 camera/no-camera behavior; Phase 2 tracking; lazy Face and Pose loading; Phase 4 Air Canvas, 3D Studio, Motion Playground, and WebGL cleanup; and Phase 5 IndexedDB persistence after reload.

**Impact:** The script exits non-zero and does not run its remaining Phase 5/6 assertions, reducing regression coverage.

**Recommended resolution direction:** Keep the already-filtered locator or give the storage-status control a stable semantic selector/role. Avoid selectors that depend on a generic styling class.

## Automated test results

| Check | Result | Evidence / notes |
|---|---|---|
| `npm test` | Pass | 20 test files, 133 tests passed (current source) |
| TypeScript (`tsc --noEmit`) | Pass within build | Vite began production compilation after TypeScript completed |
| `npm run lint` | Fail | One `no-useless-assignment` error; see H-01 |
| `npm run build` | Fail | Vite build succeeded; post-build script failed; see B-01 |
| `npm run test:a11y -- http://127.0.0.1:4173` | Pass | Axe WCAG 2.2 AA scans passed across 12 states/views; keyboard-only flow and reduced-motion check passed |
| `npm run test:smoke -- http://127.0.0.1:4173` | Partial fail | Passed all checks through persistence, then test selector failed; see M-01 |
| `npm run test:visual -- http://127.0.0.1:4173` | Partial / interrupted | Desktop and tablet: all selected views had no horizontal overflow and no console/page errors. The test server stopped before mobile scenarios, producing `ERR_CONNECTION_REFUSED`. |
| Short soak test | Not run to completion | Interrupted by environment restart before execution completed. |
| `npm audit --omit=dev --audit-level=high` | Inconclusive | Audit endpoint could not be reached (`ENOTFOUND registry.npmjs.org`); no vulnerability conclusion can be made. |

## Positive validation evidence

- Unit coverage includes gesture filtering/state machines, dynamic motions, face/pose processing, action mapping, event bus, storage, dwell/head cursor, adaptive quality, and model idle unloading.
- The accessibility test recorded zero Axe violations for Landing, onboarding, no-camera Workspace, Gallery, Air Canvas, 3D Studio, Motion Playground, Gesture Studio, Developer Playground, Settings, and Accessibility Mode (off/on).
- Fake-camera smoke coverage observed no console/page errors and no external HTTP requests during the completed camera and creative flows.
- The smoke test exercised safe local GLTF rejection/import behavior, pointer and keyboard fallbacks, local PNG capture/export, and WebGL cleanup on experience unmount.

## Test coverage and risk notes

1. **Offline-cache behavior is not unit tested.** `src/offline/offlineCache.ts` has no matching test file. Its production delivery path is also blocked by B-01.
2. **Camera and worker client lifecycle code is not directly unit tested.** Browser smoke coverage is valuable, but deterministic tests for `CameraManager`, `VisionWorkerClient`, worker failure/restart, and permission revocation would make regressions easier to isolate.
3. **Responsive mobile status remains unverified in this assessment.** Re-run visual QA after the test server is stabilized and retain the generated screenshots as review artifacts.
4. **No full-duration memory result is available.** The project specifies a 10-minute soak; the interrupted run must be repeated after build/lint gates are green.
5. **Dependency security status is unknown, not clean.** Network access prevented `npm audit`; repeat in a connected CI environment and record the lockfile/audit timestamp.

## Recommended retest order

1. Resolve B-01 and H-01.
2. Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`; all must exit 0.
3. Stabilize M-01, then re-run the full smoke test.
4. Run full responsive visual QA including mobile.
5. Run the specified 10-minute soak test against the **production preview** (`npm run preview` after a successful build), not only the development server.
6. Run `npm audit` in connected CI and perform a manual physical-device matrix for camera permissions, lighting, Safari/iOS, and low-end hardware.

## Assessment conclusion

The application’s functional foundation appears substantially implemented and many critical user journeys passed automated browser checks. It should nevertheless be treated as a **pre-release build** until the production build, lint, smoke, mobile visual, full soak, and dependency-audit gates are all green.

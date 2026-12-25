# Roadmap

GestuMotion follows an incremental 8-phase roadmap (Phase 0–7). No unrealistic calendar promises are invented; phases advance when exit criteria in [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md) are met.

```mermaid
flowchart LR
    P0["Phase 0\nResearch & Docs\n(COMPLETE)"] --> P1["Phase 1\nFoundation\n(COMPLETE)"]
    P1 --> P2["Phase 2\nGesture Engine\n(COMPLETE)"]
    P2 --> P3["Phase 3\nFace & Body\n(COMPLETE)"]
    P2 --> P4["Phase 4\nCreative Experiences\n(COMPLETE)"]
    P3 & P4 --> P5["Phase 5\nGesture Studio\n(COMPLETE)"]
    P5 --> P6["Phase 6\nA11y & Quality\n(COMPLETE)"]
    P6 --> P7["Phase 7\nProduction Ready\n(COMPLETE)"]
```

| Phase | Focus | Complexity | Primary Milestone | Status |
|---|---|---|---|---|
| **Phase 0** | Research, Competitive Audit, Architecture, Design System, Docs | — | Documentation set | **Complete** |
| **Phase 1** | App Shell (React 19 + TS + Vite 8), CameraManager, Vision Worker (`HandLandmarker`), Overlay, Diagnostics baseline | Medium | Live 2-hand skeleton running off main thread with No-Camera fallback | **Complete** |
| **Phase 2** | Pure TS Gesture Engine, One Euro Filter, Hysteresis, Interaction Event Bus, Synthetic Vitest Fixtures | High | Stable, jitter-free static + dynamic events decoupled from MediaPipe | **Complete** |
| **Phase 3** | Lazy `FaceLandmarker` (head pose, blink, mouth), `PoseLandmarker` (arms/inclination), Multi-modal combinators | Medium | Head-tilt navigation & posture signals verified | **Complete** |
| **Phase 4** | Air Canvas (2D Canvas), 3D Manipulation Studio (lazy R3F + GLB), Motion Playground (particles) | High | Flagship creative & spatial experiences | **Complete** |
| **Phase 5** | Gesture Studio (local rule builder, recording landmarks only, mappings), IndexedDB persistence | Medium | Full local-first customization + JSON export/import | **Complete** |
| **Phase 6** | Accessibility Mode polish (dwell, keyboard parity), Performance tuning, Responsive QA, Automated E2E + Axe | Medium | WCAG 2.2 AA & tiered FPS budgets met | **Complete** |
| **Phase 7** | `web-quality-audit`, optional Service Worker offline cache, CSP headers, Privacy review, Static deploy | Low–Medium | Production-ready V1 static release | **Complete** |

### Phase Completion Notes
- **Phases 0–7 are complete.** Phase 5 includes local preference storage, IndexedDB v1 persistence for gesture rules, landmark-only recordings, and action mappings, plus a quota/private-mode in-memory fallback, JSON export/import with strict validation, conflict-checked mappings, and Delete All Local Data.
- **Phase 6** adds Accessibility Mode (dwell activation ring with a 200–2000 ms delay, pointer/head/hand cursor dwell, enlarged ≥ 44 px targets, stronger focus rings, reduced motion), adaptive quality tuning from device tier and inference timings, responsive fixes validated at 1440×900, 768×1024, and 390×844, `@axe-core/playwright` WCAG 2.2 AA scans across all core views, a keyboard-only E2E flow, and a 10-minute synthetic memory soak script. The `accessibility`, `improve-animations`, `find-animation-opportunities`, and `performance` skills were not installed locally; per `docs/FRONTEND_SKILLS_GUIDE.md` §4, the documented checklists in `docs/ACCESSIBILITY.md`, `docs/MOTION_DESIGN.md`, and `docs/PERFORMANCE_STRATEGY.md` were used instead. Accessibility Mode has not yet been validated with real users with disabilities.
- **Phase 7** adds static production readiness. A strict Content Security Policy (`default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' blob: data:`; `font-src 'self' data:` for Vite-inlined font subsets; `media-src 'self' blob:`; `connect-src 'self' data:` for embedded `.gltf` data buffers; `worker-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'none'`; `frame-ancestors 'none'`) and security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and HSTS on HTTPS hosts) are served by the Vite preview server and by `public/_headers` (Netlify/Cloudflare Pages) and `vercel.json`; a build-only CSP meta tag also covers hosts that cannot set headers, such as GitHub Pages. `scripts/postbuild.mjs` fails the build if source maps exist and writes `dist/sw-manifest.json`. The optional Service Worker offline cache (`public/sw.js`, `src/offline/offlineCache.ts`) is off by default and enabled in Settings → Privacy & Local Data; it caches the 54 same-origin shell, WASM, and model files (~46 MB), serves cached assets with `ignoreVary` because the preview server sets `Vary: Origin`, launches the app and Workspace offline, and is removed when switched off or when Delete All Local Data runs. `npm audit` reports 0 vulnerabilities. Lighthouse on the landing build scored Performance 100, Accessibility 100, Best Practices 100, and SEO 100; the remaining advisory items are unused CSS/JS and render-blocking font CSS. The `web-quality-audit` and `best-practices` skills were not installed locally; their upstream `SKILL.md` checklists were read and applied manually, as recorded in `docs/FRONTEND_SKILLS_GUIDE.md` §4. `npm run test:production` covers headers, CSP violations, self-hosted WASM under CSP, offline launch, and cache cleanup. Static-host header files (Netlify/Cloudflare/Vercel) were not deployed; verify headers once after the first real deploy.
- **Roadmap complete:** Phases 0–6 are V1 and Phase 7 is the production release. V2 ideas in `docs/FEATURE_CATALOG.md` (motion games, educational simulations, k-NN custom classifier) are outside this roadmap.

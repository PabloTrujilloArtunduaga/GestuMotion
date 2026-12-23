# Roadmap

GestuMotion follows an incremental 8-phase roadmap (Phase 0–7). No unrealistic calendar promises are invented; phases advance when exit criteria in [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md) are met.

```mermaid
flowchart LR
    P0["Phase 0\nResearch & Docs\n(COMPLETE)"] --> P1["Phase 1\nFoundation\n(Low-Med)"]
    P1 --> P2["Phase 2\nGesture Engine\n(Med-High)"]
    P2 --> P3["Phase 3\nFace & Body\n(Med)"]
    P2 --> P4["Phase 4\nCreative Experiences\n(Med-High)"]
    P3 & P4 --> P5["Phase 5\nGesture Studio\n(Med)"]
    P5 --> P6["Phase 6\nA11y & Quality\n(Med)"]
    P6 --> P7["Phase 7\nProduction Ready\n(Low-Med)"]
```

| Phase | Focus | Complexity | Primary Milestone |
|---|---|---|---|
| **Phase 0** | Research, Competitive Audit, Architecture, Design System, Docs | — | **Complete** (this documentation set) |
| **Phase 1** | App Shell (React 19 + TS + Vite 8), CameraManager, Vision Worker (`HandLandmarker`), Overlay, Diagnostics baseline | Medium | Live 2-hand skeleton running off main thread with No-Camera fallback |
| **Phase 2** | Pure TS Gesture Engine, One Euro Filter, Hysteresis, Interaction Event Bus, Synthetic Vitest Fixtures | High | Stable, jitter-free static + dynamic events decoupled from MediaPipe |
| **Phase 3** | Lazy `FaceLandmarker` (head pose, blink, mouth), `PoseLandmarker` (arms/inclination), Multi-modal combinators | Medium | Head-tilt navigation & posture signals verified |
| **Phase 4** | Air Canvas (2D Canvas), 3D Manipulation Studio (lazy R3F + GLB), Motion Playground (particles) | High | Flagship creative & spatial experiences |
| **Phase 5** | Gesture Studio (local rule builder, recording landmarks only, mappings), IndexedDB persistence | Medium | Full local-first customization + JSON export/import |
| **Phase 6** | Accessibility Mode polish (dwell, keyboard parity), Performance tuning, Responsive QA, Automated E2E + Axe | Medium | WCAG 2.2 AA & tiered FPS budgets met |
| **Phase 7** | `web-quality-audit`, optional Service Worker offline cache, CSP headers, Privacy review, Static deploy | Low–Medium | Production-ready V1 static release |

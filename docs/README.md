# GestuMotion Documentation Index

Welcome to the master technical specification for **GestuMotion** (*Move Naturally. Interact Digitally.*). Every document here is structured to avoid duplication while giving an independent engineer enough detail to build the application without rediscovering requirements or inventing architecture.

> **Current Phase:** Research, Architecture & Documentation (no production code implemented yet).  
> **Primary Architecture Decision:** Strictly frontend-only SPA using React 19, TypeScript, Vite, self-hosted `@mediapipe/tasks-vision`, Three.js, Web Workers, and local browser storage.

## Product Documentation

| Document | Purpose |
|---|---|
| [PROJECT_VISION.md](PROJECT_VISION.md) | Vision, value proposition, core principles, scope boundaries, and product pillars |
| [PROBLEM_STATEMENT.md](PROBLEM_STATEMENT.md) | Structured analysis of Problems A–G with feasibility, risks, and core vs experimental split |
| [TARGET_AUDIENCE.md](TARGET_AUDIENCE.md) | Primary/secondary personas, contexts of use, and hardware assumptions |
| [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md) | Functional and non-functional requirements with IDs and priorities |
| [FEATURE_CATALOG.md](FEATURE_CATALOG.md) | Complete catalog of modules, capabilities, and release phasing (MVP → V2) |
| [USE_CASES.md](USE_CASES.md) | Detailed end-to-end user scenarios, preconditions, flows, and failure paths |

## Research Documentation

| Document | Purpose |
|---|---|
| [COMPETITIVE_ANALYSIS.md](COMPETITIVE_ANALYSIS.md) | Evidence-based audit of 6 open-source reference repos, licenses, and comparison matrix |
| [TECHNICAL_RESEARCH.md](TECHNICAL_RESEARCH.md) | Official MediaPipe Tasks Vision, Web Workers, WebGL/WebGPU, and rendering API research |
| [TECHNOLOGY_COMPARISON.md](TECHNOLOGY_COMPARISON.md) | Trade-off matrices for CV libraries, 3D engines, state managers, and build tooling |
| [REFERENCES.md](REFERENCES.md) | Canonical bibliography of official specs, repos, papers, and verified package versions |

## Architecture Documentation

| Document | Purpose |
|---|---|
| [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md) | High-level layered architecture, strict frontend-only boundaries, and runtime topology |
| [FRONTEND_ARCHITECTURE.md](FRONTEND_ARCHITECTURE.md) | Folder structure, dependency rules, React/Zustand separation, and error boundaries |
| [COMPUTER_VISION_ARCHITECTURE.md](COMPUTER_VISION_ARCHITECTURE.md) | Option A (Holistic) vs Option B (Modular), worker scheduling, hand/face/pose specs |
| [DATA_FLOW.md](DATA_FLOW.md) | End-to-end frame → landmark → gesture → interaction → render data pipeline |
| [GESTURE_ENGINE.md](GESTURE_ENGINE.md) | Normalization, One Euro smoothing, rule-based scoring, hysteresis, and Gesture Studio |
| [INTERACTION_ENGINE.md](INTERACTION_ENGINE.md) | MediaPipe-agnostic typed event contracts, lifecycle, cancellation, and dispatch |
| [EXPERIENCE_PLUGIN_SYSTEM.md](EXPERIENCE_PLUGIN_SYSTEM.md) | Typed `ExperienceRegistry`, lifecycle contracts, camera/tracking requirements |
| [LOCAL_STORAGE_ARCHITECTURE.md](LOCAL_STORAGE_ARCHITECTURE.md) | IndexedDB and LocalStorage schemas, quotas, export/import, and deletion controls |

## Frontend Design Documentation

| Document | Purpose |
|---|---|
| [DESIGN_DIRECTION.md](DESIGN_DIRECTION.md) | Exploration of 3 visual directions, comparison, selection (**Optical Bench**), anti-generic audit |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Exact HEX palette, typography (`Space Grotesk` + `JetBrains Mono`), spacing, surfaces, states |
| [UI_UX_SPECIFICATION.md](UI_UX_SPECIFICATION.md) | Written wireframes and layout rules for all 8 core views |
| [USER_FLOWS.md](USER_FLOWS.md) | Onboarding, camera permission, calibration, custom gesture recording, and fallback flows |
| [COMPONENT_SPECIFICATION.md](COMPONENT_SPECIFICATION.md) | Core UI component APIs, states, keyboard behavior, and ARIA contracts |
| [MOTION_DESIGN.md](MOTION_DESIGN.md) | Motion tokens, curves, interruptibility, reduced-motion rules, and non-animated elements |
| [FRONTEND_SKILLS_GUIDE.md](FRONTEND_SKILLS_GUIDE.md) | Validation status of the 5 required agent skills and execution matrix for future phases |

## Engineering Documentation

| Document | Purpose |
|---|---|
| [TECH_STACK.md](TECH_STACK.md) | Locked stack versions, licenses, rationale, and explicitly forbidden dependencies |
| [PERFORMANCE_STRATEGY.md](PERFORMANCE_STRATEGY.md) | Tiered FPS budgets, worker offloading, zero-copy transfers, and adaptive quality |
| [ACCESSIBILITY.md](ACCESSIBILITY.md) | WCAG 2.2 AA strategy, alternative inputs, calibration, and inclusive testing |
| [PRIVACY_SECURITY.md](PRIVACY_SECURITY.md) | Zero-upload guarantee, camera lifecycle, self-hosted assets, CSP, and safe imports |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | Unit (synthetic landmarks), integration, E2E, performance, and visual regression |
| [BROWSER_COMPATIBILITY.md](BROWSER_COMPATIBILITY.md) | Support matrix for WebRTC, Workers, OffscreenCanvas, WebGL2, and WebGPU |
| [RISKS_AND_LIMITATIONS.md](RISKS_AND_LIMITATIONS.md) | Technical, UX, privacy, and licensing risks with concrete mitigations |
| [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) | Formal Architecture Decision Records (ADR-001 through ADR-008) |

## Development Planning

| Document | Purpose |
|---|---|
| [ROADMAP.md](ROADMAP.md) | Phased roadmap (Phase 0 through Phase 7) with Mermaid timeline and complexity |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Detailed task breakdown, dependencies, deliverables, and testing per phase |
| [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md) | Verifiable pass/fail exit gates for MVP and subsequent releases |
| [GLOSSARY.md](GLOSSARY.md) | Standardized terminology for HCI, computer vision, and GestuMotion architecture |

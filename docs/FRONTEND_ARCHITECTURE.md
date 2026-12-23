# Frontend Architecture

## 1. Proposed Source Layout

```text
src/
├── app/                     # App shell, router/view switcher, ErrorBoundary, providers
├── styles/                  # Design tokens (tokens.css), global reset, utilities
├── components/              # Reusable Optical Bench UI primitives (Button, Slider, Gauge...)
├── state/                   # Zustand store (low-frequency UI, settings, active experience)
├── camera/                  # WebRTC CameraManager, permissions, device enumeration
├── vision/                  # ONLY directory allowed to import @mediapipe/tasks-vision
│   ├── types.ts             # Raw vision output adapters
│   ├── workerClient.ts      # Main-thread RPC + ImageBitmap backpressure queue
│   ├── vision.worker.ts     # Web Worker hosting MediaPipe tasks + OffscreenCanvas
│   └── capabilityProbe.ts   # Device tier & WebGL/OffscreenCanvas/WebGPU probe
├── gesture/                 # Pure, dependency-free TypeScript (unit-testable w/o DOM)
│   ├── normalize.ts         # Origin/scale invariance
│   ├── oneEuro.ts           # Adaptive smoothing filter
│   ├── features.ts          # Finger curl, angles, palm orientation, pinch distance
│   ├── poses.ts             # Rule-based static pose scorers
│   ├── motions.ts           # Ring-buffer dynamic motion detectors
│   ├── stateMachine.ts      # Hysteresis, debounce, cooldown lifecycle
│   └── synthetic.ts         # Recorded/synthetic landmark fixtures for testing
├── interaction/             # MediaPipe-agnostic typed EventBus & action mapping
│   ├── events.ts            # Canonical InteractionEvent union & payload contracts
│   ├── eventBus.ts          # Zero-allocation pub/sub for experiences & throttled HUD
│   └── actionMapper.ts      # Binds gesture IDs -> user-configured actions
├── storage/                 # LocalStorage prefs + IndexedDB schemas (gestures, canvas)
├── experiences/             # Independent lazy-loaded product modules
│   ├── registry.ts          # Typed ExperienceRegistry
│   ├── workspace/           # Motion Workspace (central preview + live overlay)
│   ├── developer/           # Developer Playground (diagnostics & fixture playback)
│   ├── air-canvas/          # Air Canvas (2D Canvas drawing)
│   ├── studio-3d/           # 3D Manipulation Studio (lazy R3F + Three.js)
│   ├── playground/          # Motion Playground (particles, lazy R3F)
│   ├── gesture-studio/      # Local-first gesture & mapping builder
│   └── accessibility/       # Accessibility Mode & calibration presets
└── main.tsx
```

## 2. Dependency Direction Rules

Enforce unidirectional imports (validated via ESLint `no-restricted-imports` in future implementation):

- `gesture/` → **ZERO** imports from `react`, `three`, `@mediapipe/tasks-vision`, or DOM APIs.
- `interaction/` → may import types from `gesture/`, never from `vision/` or `experiences/`.
- `experiences/*` → may import from `interaction/`, `components/`, `state/`, `storage/`; **never** from `vision/` (no direct MediaPipe calls).
- `vision/` → solely responsible for `@mediapipe/tasks-vision` and worker protocol.

## 3. State Separation Strategy

| Data Category | Storage Mechanism | Update Rate |
|---|---|---|
| Raw landmarks, smoothed points, trails | Mutable `TrackingBuffer` / `Float32Array` refs | 15–60 Hz (never React state) |
| Discrete gesture transitions | `InteractionEventBus` subscribers | On change (sparse) |
| HUD telemetry & active gesture label | Zustand store (throttled `requestAnimationFrame`/timer) | ≤ 10 Hz |
| User preferences, mappings, active view | Zustand store + LocalStorage / IndexedDB | On user action |

## 4. Error Boundaries & Resilience

- Top-level `AppErrorBoundary` catches fatal shell failures.
- Per-experience `ExperienceErrorBoundary` isolates WebGL context loss or corrupt `.glb` imports so the rest of the platform stays functional.
- Worker crash/timeout triggers clean restart or graceful degradation to CPU delegate / No-Camera Mode.

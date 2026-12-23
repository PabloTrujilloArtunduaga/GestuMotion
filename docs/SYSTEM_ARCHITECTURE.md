# System Architecture

GestuMotion is a **strictly frontend-only Single Page Application (SPA)**. All video capture, ML inference, gesture recognition, experience rendering, and persistence happen inside the user's browser.

## 1. High-Level Layered Architecture

```mermaid
flowchart TD
    subgraph Browser["Browser Runtime (Strictly Local — No Backend)"]
        direction TB
        CAM["WebRTC Camera Manager\n(getUserMedia / Device Selector)"]
        PIPE["Video Frame Scheduler\n(createImageBitmap + Backpressure)"]

        subgraph Worker["Dedicated Vision Web Worker"]
            direction TB
            MM["Model Manager\n(Self-hosted WASM + .task)"]
            HL["Hand Landmarker"]
            FL["Face Landmarker (Lazy)"]
            PL["Pose Landmarker (Lazy)"]
        end

        subgraph Engine["Pure TypeScript Core Engine"]
            direction TB
            NORM["Landmark Normalizer\n(Origin + Scale Invariance)"]
            FILT["One Euro Smoother\n(Adaptive Cutoff)"]
            GEST["Gesture Recognition Engine\n(Rules, Hysteresis, Motions)"]
            INTER["Interaction Event Bus\n(MediaPipe-Agnostic Contracts)"]
        end

        subgraph App["Application Shell & Rendering"]
            direction TB
            REGS["Typed Experience Registry\n(Lazy Dynamic Import)"]
            EXP["Active Experience\n(Canvas 2D / Three.js / R3F)"]
            UI["React 19 UI Shell\n(Zustand <=10 Hz Snapshots)"]
            STOR["Local Persistence\n(LocalStorage + IndexedDB)"]
        end
    end

    CAM --> PIPE
    PIPE -- "Transferable ImageBitmap\n(zero-copy)" --> Worker
    MM --> HL & FL & PL
    HL & FL & PL -- "Raw Landmarks\n(TypedArrays / POJOs)" --> NORM
    NORM --> FILT --> GEST --> INTER
    INTER --> EXP
    INTER -- "Throttled HUD snapshot" --> UI
    REGS --> EXP
    UI --> STOR
    EXP --> STOR
    UI -. "Controls / Calibration" .-> CAM & GEST & MM
```

## 2. Core Architectural Boundaries

1. **Zero Backend Boundary:** No API servers, databases, auth services, or cloud AI endpoints. Static hosting serves HTML, JS, CSS, WASM, and `.task` weights.
2. **Thread Boundary:** Heavy ML inference runs in a dedicated **Web Worker** (`vision.worker.ts`) so the main thread remains free for UI input, CSS transitions, and 60 FPS Canvas/Three.js rendering.
3. **MediaPipe Isolation Boundary:** Only `src/vision/` imports `@mediapipe/tasks-vision`. Everything downstream (Gesture Engine, Interaction Engine, Experiences, React UI) operates solely on GestuMotion's internal normalized types.
4. **High-Frequency vs Low-Frequency Boundary:** 30–60 Hz landmark arrays and motion trails live in **mutable ring buffers / refs** read directly by Canvas/WebGL loops. React/Zustand only receive throttled state snapshots (≤10 Hz) and discrete lifecycle transitions (`GESTURE_STARTED`, `HAND_LOST`, etc.).

## 3. Runtime Asset Topology

```text
/ (Static Origin — HTTPS or localhost)
├── index.html
├── assets/          # Bundled JS/CSS + lazy-loaded experience chunks
├── wasm/            # Self-hosted @mediapipe/tasks-vision WASM binaries
└── models/          # Self-hosted .task model files (loaded on demand)
    ├── hand_landmarker.task
    ├── face_landmarker.task   (fetched only when Face/Accessibility enabled)
    └── pose_landmarker_lite.task (fetched only when Pose enabled)
```

Notice the distinction: **downloading static model files once** from the app's own origin (or service worker cache) is **not** sending camera data to an external service.

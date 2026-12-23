# Data Flow

This document traces the lifecycle of a single webcam frame from sensor capture to visual feedback, highlighting thread boundaries and memory ownership.

```mermaid
sequenceDiagram
    participant Cam as Camera (HTMLVideoElement)
    participant Main as Main Thread Scheduler
    participant Wkr as Vision Web Worker
    participant Eng as Gesture Engine
    participant Bus as Interaction Event Bus
    participant Rnd as Canvas / Three.js Loop
    participant UI as React Shell (Zustand)

    Cam->>Main: New video frame available (currentTime changed)
    alt workerInFlight == true
        Main-->>Main: Drop frame (backpressure — keep latency low)
    else workerInFlight == false
        Main->>Main: createImageBitmap(video)
        Main->>Wkr: postMessage({ type: "DETECT", frame, ts }, [frame])
        Note over Wkr: Zero-copy ownership transferred
        Wkr->>Wkr: landmarker.detectForVideo(frame, ts)
        Wkr->>Wkr: frame.close() (mandatory cleanup)
        Wkr-->>Main: postMessage({ type: "RESULT", landmarks, ts, inferMs })
    end
    Main->>Eng: processFrame(landmarks, ts)
    Eng->>Eng: Normalize -> One Euro Filter -> Features -> Poses/Motions
    Eng->>Bus: Write mutable TrackingBuffer (60 Hz)
    Eng->>Bus: Emit discrete InteractionEvents (state changes)
    Bus->>Rnd: Read TrackingBuffer in requestAnimationFrame
    Bus-->>UI: Throttled snapshot (<=10 Hz) to Zustand HUD
```

## Memory & Ownership Rules

1. **ImageBitmap Transfer:** Every `ImageBitmap` transferred to `vision.worker.ts` becomes neutered on the main thread and **must** be explicitly released via `frame.close()` in a `try / finally` block inside the worker.
2. **Pre-Allocated Buffers:** Where practical, landmark history for dynamic motions uses fixed-size circular ring buffers (e.g., last 60 samples per hand) to avoid per-frame garbage collection spikes.
3. **Timestamps:** Always pass a strictly monotonic timestamp (`performance.now()`) to `detectForVideo`. Duplicate or decreasing timestamps cause MediaPipe errors.
4. **Mirroring Convention:** Raw camera coordinates remain unmirrored internally until display/interaction projection, where user-facing `mirrorX` flips `x = 1 - x` consistently for both preview canvas and pointer mapping (while keeping handedness labels accurate for the user's actual hand).

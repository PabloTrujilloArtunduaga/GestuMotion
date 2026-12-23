# User Flows

## 1. Onboarding & Permission Flow

```mermaid
flowchart TD
    A["Open GestuMotion Landing"] --> B["Click Launch Workspace"]
    B --> C{"Camera Permission\nAlready Granted?"}
    C -- Yes --> D["Start CameraManager + Load Hand Model"]
    C -- No --> E["Show Calm Privacy Notice\n(No auto-prompt)"]
    E --> F{"User Choice"}
    F -- "Enable Camera" --> G["navigator.mediaDevices.getUserMedia()"]
    F -- "Continue without Camera" --> H["No-Camera / Keyboard Mode"]
    G -- Granted --> D
    G -- "Denied / No Device" --> I["Clear Recoverable Notice\n+ Switch to No-Camera Mode"]
    D --> J["Calibration Check (Lighting & Framing)"]
    J --> K["Live Motion Workspace Ready"]
```

## 2. Custom Gesture Creation Flow (Gesture Studio)
1. Open Gesture Studio → select modality (`Hand`, `Face`, or `Pose`).
2. Choose **New Rule** (or duplicate preset).
3. Adjust finger-curl / angle constraints or record landmark-only reference samples.
4. Set `enter`, `exit`, `debounceMs`, and `cooldownMs`.
5. Run **Live False-Positive Check** (5–10 s natural idle hand motion).
6. Assign Action ID (check duplicate warning).
7. Save to IndexedDB (`gestureDefinitions` + `actionMappings`).

## 3. Tracking-Loss & Error Recovery Flow
- Hand leaves frame → `HAND_LOST` → `GESTURE_CANCELLED` → UI dims reticle smoothly to amber/muted without alarm popups → resumes automatically when hand re-enters.
- Camera disconnected mid-session → stop dead tracks, clear live tally, offer device re-scan or No-Camera Mode.
- WebGL context lost in 3D Studio → `ExperienceErrorBoundary` displays concise **Restore 3D Context** button while keeping shell navigation alive.

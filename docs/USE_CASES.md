# Use Cases

## UC-01: First-Time Launch & Camera Onboarding
- **Actor:** Everyday User ("Sam")
- **Preconditions:** Modern HTTPS/localhost browser; webcam available.
- **Main Flow:**
  1. User opens GestuMotion landing view (no camera prompt yet).
  2. User selects **Launch Workspace** and reviews concise privacy notice ("Video stays on this device").
  3. User clicks **Enable Camera**; browser prompts for permission.
  4. User grants permission; Web Worker loads self-hosted `hand_landmarker.task` (~7.5 MB).
  5. Calibration guide confirms lighting and hand framing; live skeleton overlay appears.
- **Alternate / Failure Flow:** User denies permission → app switches cleanly to **No-Camera Mode** with keyboard/pointer controls and synthetic demo playback option (no broken loops or modal lockouts).

## UC-02: Manipulate a 3D Model with Both Hands
- **Actor:** Creative Technologist ("Maya")
- **Preconditions:** Tracking active; 3D Manipulation Studio selected; `.glb` model loaded or default mesh active.
- **Main Flow:**
  1. User pinches with dominant hand → `GESTURE_STARTED(pinch)` locks onto target object.
  2. Moving dominant hand rotates/translates object smoothly via quaternion delta + One Euro filter.
  3. Bringing second hand in and spreading both hands triggers `two_hand_spread` → proportional zoom/scale.
  4. Opening fingers releases grip (`GESTURE_COMPLETED`); inertia damps cleanly to zero.
- **Failure Flow:** Dominant hand leaves frame mid-grab → `HAND_LOST` triggers `GESTURE_CANCELLED` within 150 ms; object stays safely at last valid transform instead of snapping to origin.

## UC-03: Sketch and Export in Air Canvas
- **Actor:** Maya or Sam
- **Preconditions:** Hand tracking active (or mouse/pointer fallback selected).
- **Main Flow:**
  1. User selects Air Canvas from Experience Gallery.
  2. User points index finger to position optical reticle (hover/non-drawing state).
  3. User pinches (or holds configured draw toggle) to begin stroke; trajectory is smoothed and rendered on dedicated 2D canvas layer.
  4. User releases pinch to lift brush; presses **Undo** (or keyboard `Ctrl+Z`) if needed.
  5. User exports PNG locally or saves snapshot to IndexedDB.

## UC-04: Configure a Custom Mapping in Gesture Studio
- **Actor:** HCI Engineer ("Diego")
- **Preconditions:** Workspace active; user navigates to Gesture Studio.
- **Main Flow:**
  1. Diego selects input modality (`Hand`), chooses an existing pose or records a new rule-based definition.
  2. Adjusts `enter` / `exit` confidence thresholds and `cooldownMs`.
  3. Tests live false-positive counter while moving hands naturally in idle pose.
  4. Binds the gesture to an action (e.g., `canvas.clear` or `workspace.pause`) and saves locally to IndexedDB.
- **Failure Flow:** Conflicting mapping detected → UI highlights the duplicate binding and requires explicit resolution before saving.

## UC-05: Navigate with Head Movement (Accessibility Mode)
- **Actor:** Accessibility Evaluator ("Elena")
- **Preconditions:** Accessibility Mode enabled; `FaceLandmarker` loaded on demand.
- **Main Flow:**
  1. System calibrates neutral head pitch/yaw over 1.5 seconds.
  2. Tilting head left/right beyond configurable dead zone scrolls focus or steers UI carousel.
  3. Holding gaze/tilt on an enlarged target completes dwell ring (`dwellMs` configurable) to activate.
  4. User can override or cancel at any time with `Tab` / `Enter` / `Escape`.

## UC-06: Diagnose Jitter & Latency in Developer Playground
- **Actor:** Diego
- **Preconditions:** Developer Playground open.
- **Main Flow:**
  1. Diego monitors separate **Inference FPS**, **Render FPS**, and **Worker Round-Trip Latency** gauges.
  2. Switches between live camera and a recorded JSON landmark fixture for reproducible debugging.
  3. Inspects `GESTURE_UPDATED` event payload stream and verifies cooldown transitions prevent flicker.

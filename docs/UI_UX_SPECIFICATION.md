# UI/UX Specification

Written wireframes for all 8 core views. Notice that the **live visual canvas always dominates**—no marketing card clutter or nested dashboard boxes.

## 1. Landing / Product Introduction
```text
+-------------------------------------------------------------------+
| GESTUMOTION                              [Experiences] [Launch]   |
+-------------------------------------------------------------------+
|                                                                   |
|   Move Naturally.                        +---------------------+  |
|   Interact Digitally.                    | Live Optical        |  |
|                                          | Vector Schematic    |  |
|   Real-time, local-only gesture          | (minimal SVG/canvas |  |
|   interaction in your browser.           |  no camera prompt!) |  |
|                                          +---------------------+  |
|   [ Launch Workspace ]   [ Explore No-Camera Mode ]               |
|                                                                   |
|   01 Local Inference · 02 Modular Engine · 03 Keyboard Parity     |
+-------------------------------------------------------------------+
```

## 2. Main Motion Workspace
```text
+-------------------------------------------------------------------+
| GM  Workspace v   [Hand● Face○ Pose○]    [CAM LIVE ●] [Start/Stop]|
+--------------------------------------------------+----------------+
|                                                  | ACTIVE GESTURE |
|                                                  | PINCH    0.91  |
|          FULL-BLEED LIVE STAGE                   | [████████░░]   |
|     (Mirrored video + clean skeleton vector      |                |
|      overlay + calibration crosshair)            | MODULES        |
|                                                  | [x] Hand (2)   |
|                                                  | [ ] Face       |
|                                                  | [ ] Pose       |
|                                                  | [Preview: On]  |
+--------------------------------------------------+----------------+
| INF 28 fps | RND 60 fps | LAT 34 ms | GPU | Mirror: ON            |
+-------------------------------------------------------------------+
```

## 3. Experience Gallery
Clean horizontal/editorial index list (not generic glowing SaaS cards) showing title, concise purpose, required modalities (`Hand`, `Face`, `Pose`), keyboard parity badge, and **Open** action.

## 4. Gesture Studio
Split view: left = live test viewfinder with threshold band (`exit` ↔ `enter` lines on live score sparkline); right = rule editor, sensitivity/cooldown sliders, mapping table, and Save/Export JSON controls.

## 5. 3D Manipulation Studio
Full-bleed Three.js viewport with minimal floating toolbar (Grab / Rotate / Scale mode readout, Reset View, Import `.glb`). Collapsible right inspector for material (Color, Roughness, Metalness) and lighting presets. Always supports mouse orbit + keyboard transforms.

## 6. Developer Playground
Three-pane precision diagnostic bench: (1) Live/Fixture Landmark Canvas, (2) Raw Coordinates & Hysteresis State table (`IDLE`/`CANDIDATE`/`ACTIVE`/`COOLDOWN`), (3) Filterable Interaction Event Log with monospace timestamps.

## 7. Settings & Calibration
Grouped hairline list: Camera & Mirroring, Smoothing (`minCutoff`, `beta`), Accessibility (Dwell ms, Sensitivity, Reduced Motion, High-Contrast Focus), Local Storage (Export / Delete All Data).

## 8. Onboarding & Camera Permissions
Calm, focused inline overlay inside the Workspace stage (never a dark-pattern blocker): concise 3-line privacy pledge ("Processed locally. Never uploaded."), **Enable Camera** primary button, and **Continue without Camera** secondary button.

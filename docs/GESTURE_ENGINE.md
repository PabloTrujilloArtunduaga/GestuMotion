# Gesture Engine

The Gesture Engine (`src/gesture/`) is a pure, dependency-free TypeScript pipeline that converts noisy raw landmarks into stable, low-latency, configurable gestures.

## 1. Processing Pipeline

```mermaid
flowchart LR
    RAW["Raw Landmarks\n(Hand / Face / Pose)"] --> NORM["1. Normalization\n(Origin + Scale)"]
    NORM --> SMOOTH["2. One Euro Filter\n(Adaptive Smoothing)"]
    SMOOTH --> FEAT["3. Feature Extraction\n(Curls, Pinch, Angles, Velocity)"]
    FEAT --> POSE["4a. Static Pose Scorer\n(Rule-based 0..1)"]
    FEAT --> MOT["4b. Dynamic Motion\n(Ring Buffer Trails)"]
    FEAT --> MULTI["4c. Two-Hand & Multi-Modal\nCombinators"]
    POSE & MOT & MULTI --> SM["5. State Machine\n(Hysteresis, Debounce, Cooldown)"]
    SM --> OUT["Typed Interaction Events"]
```

## 2. Core Stages

### 2.1 Landmark Normalization
- Translate origin to wrist (hand landmark `0`) or mid-hip/mid-shoulder (pose).
- Divide distances by palm scale (`dist(wrist, middle_mcp)`) or shoulder width so gesture thresholds are invariant to camera distance.

### 2.2 Motion Smoothing (One Euro Filter)
- Preferred over simple EMA/lerp because it minimizes jitter when still while keeping lag low during fast movement.
- Tunable parameters per preset:
  - `minCutoff` (default `1.0–1.5 Hz`): lower = smoother at rest.
  - `beta` (default `0.02–0.05`): higher = less lag during rapid motion.
  - `dCutoff` (`1.0 Hz`): derivative filter cutoff.

### 2.3 Rule-Based Static Pose Scoring
Each pose evaluates normalized features (finger extension/curl ratio, thumb–index distance, palm normal) into a continuous score `s ∈ [0, 1]`. Deterministic rules are preferred over neural classifiers because they are transparent, debuggable, tunable, and zero-training.

Default library:
- `open_palm` (all 5 fingers extended)
- `closed_fist` (all 4 fingers curled, thumb tucked)
- `index_point` (index extended, others curled)
- `pinch` (thumb tip `4`–index tip `8` normalized distance below threshold)
- `peace` (index + middle extended, ring + pinky curled)
- `thumb_up` / `thumb_down` (thumb extended vertically relative to wrist, fingers curled)

### 2.4 Hysteresis, Debouncing & Cooldowns (False-Positive Prevention)
```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> CANDIDATE: score >= enter (0.65)
    CANDIDATE --> IDLE: score < enter
    CANDIDATE --> ACTIVE: held >= debounceMs (70ms)
    ACTIVE --> ACTIVE: score >= exit (0.45)
    ACTIVE --> COOLDOWN: score < exit OR HAND_LOST
    COOLDOWN --> IDLE: elapsed >= cooldownMs (150ms)
```
- **Dead Zones:** Ignore micro-movements below configured radius for pointing, cursor, and head-tilt navigation.
- **Takeover Margin:** A competing pose must beat the currently active pose by `margin >= 0.08` to replace it.
- **Tracking-Loss Recovery:** Losing tracking emits `GESTURE_CANCELLED` (not `COMPLETED`) so grabbed objects don't trigger accidental clicks/throws.

### 2.5 Dynamic Motions & Two-Hand Gestures
Evaluated over a 60-sample circular ring buffer:
- `swipe_left / right / up / down`: sustained directional velocity above threshold with straightness ratio check.
- `circle_cw / circle_ccw`: cumulative angular change over sliding window.
- `two_hand_spread` / `two_hand_pinch`: delta distance between left & right palm centers.
- **Multi-Modal Combinations:** e.g., `head_tilt` + `pinch`, or `raised_arm` + `open_palm`, composed declaratively in the combinator layer.

## 3. Gesture Studio (Local-First Customization)
Phase 5 enables users to:
1. Select modality (`Hand`, `Face`, `Pose`).
2. Create a rule-based gesture definition or adjust an existing preset.
3. Record landmark-only example sequences (never raw video).
4. Tune `enter`, `exit`, `debounceMs`, `cooldownMs`, and dead zone.
5. Preview live recognition and idle false-positive count.
6. Save/export/import JSON configs locally in IndexedDB.

**ML Extension Policy:** Do **not** add TensorFlow.js training or complex classifiers unless deterministic rules + lightweight DTW/k-NN matching prove insufficient on real user recordings.

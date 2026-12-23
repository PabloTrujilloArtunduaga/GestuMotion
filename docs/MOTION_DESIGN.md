# Motion Design

Grounded in Emil Kowalski's motion engineering principles (`find-animation-opportunities` and `improve-animations`): **animate only what communicates state, spatial feedback, or direct manipulation. Reject everything decorative.**

## 1. Motion Tokens (`src/styles/motion.css`)

```css
:root {
  --gm-dur-instant: 80ms;    /* button press, active state */
  --gm-dur-fast: 150ms;      /* hover, focus ring, toggle */
  --gm-dur-base: 240ms;      /* inspector rail, drawer, view swap */
  --gm-dur-slow: 360ms;      /* onboarding fade, modal reveal */

  /* Snappy, non-bouncy instrument curves */
  --gm-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --gm-ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
}
```

## 2. Where Motion IS Appropriate
- **Direct tracking feedback (60 Hz canvas/WebGL):** Skeleton lines, optical reticle, Air Canvas strokes, 3D transforms—driven by live data + One Euro smoothing, **not** CSS transitions.
- **State transitions (CSS GPU properties only: `transform`, `opacity`):**
  - Inspector rail / mobile sheet slide (`--gm-dur-base`, `--gm-ease-out`, interruptible).
  - Button press micro-tactility (`transform: scale(0.98)`, `--gm-dur-instant`).
  - Experience view crossfade (`opacity`, `--gm-dur-fast`).
  - Active gesture confirmation flash on `ConfidenceMeter` (subtle 120 ms opacity pulse on `GESTURE_STARTED`).
  - Dwell activation ring progress (linear SVG `stroke-dashoffset` matching exact `dwellMs`).

## 3. Where Motion MUST Be Rejected
- No ambient floating blobs, pulsing gradients, or fake radar sweeps.
- No repeated fade-and-slide entrance animations on lists or repeated controls.
- No spring bounce on technical sliders, modals, or telemetry values.
- Never animate `width`, `height`, `top`, `left`, or `filter: blur()` on layout containers.

## 4. Interruption & Reduced Motion
- All UI transitions must be CSS-based or Web Animations API so rapid toggling smoothly reverses mid-flight.
- **Mandatory Reduced Motion:** Under `@media (prefers-reduced-motion: reduce)` OR when the user toggles **Reduced Motion** in Settings:
  - Set transition durations to `0.01ms`.
  - Disable crossfades, camera parallax, and particle ambient drift.
  - Keep instantaneous functional feedback (active state color/border, static reticle).

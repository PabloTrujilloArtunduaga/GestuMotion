# Accessibility & Inclusive Interaction

**Target Standard:** WCAG 2.2 Level AA. Accessibility is a first-class architectural requirement—never a post-launch patch.

## 1. Fundamental Accessibility Rule
> **Gestures are never the sole input method.** Every navigation action, setting, and core experience must remain operable using **keyboard**, **mouse/pointer**, or **touch** even when no camera is connected or permission is denied.

## 2. Explicit Scope & Limitations
Gesture recognition is **not** universally suitable for every disability (e.g., involuntary tremors, limited upper-body mobility, restricted neck range, blindness, or low-light environments). GestuMotion offers alternative modalities and calibration controls, but makes **no medical or clinical assistive-device claims** without formal user testing involving people with disabilities.

## 3. WCAG 2.2 AA Implementation Checklist
- **Contrast:** Primary ink (`#EDEFF2`) ~15.4:1, secondary (`#A2AAB6`) ~7.6:1, accents ≥ 5.1:1 against `#111214`. No text conveyed by color alone.
- **Keyboard Navigation:** Full `Tab` / `Shift+Tab` order, `Escape` closes drawers/modals, `Space`/`Enter` toggles controls, arrow keys adjust sliders and move 3D/canvas cursor in fallback mode.
- **Focus Visibility:** Crisp `2px solid #EDEFF2` outline with `2px` offset (`:focus-visible`) on all interactive controls.
- **Target Size:** ≥ 36px desktop default; ≥ **44×44 px** on touch devices and in **Accessibility Mode**.
- **Semantic HTML & ARIA:** Landmarks (`header`, `main`, `aside`, `footer`), `aria-pressed`, `role="meter"`, polite `aria-live="polite"` only for meaningful state transitions (never high-frequency coordinates).
- **Reduced Motion:** Automatically honors `prefers-reduced-motion: reduce` plus an explicit toggle in Settings.

## 4. Accessibility Mode Features
- **Head-Orientation Navigation:** Neutral-pose calibration + configurable pitch/yaw dead zones.
- **Dwell Activation:** Hold pointer/head/hand over an enlarged target for configurable `200 ms – 2000 ms` with linear ring progress.
- **Sensitivity & Smoothing Sliders:** Higher smoothing reduces tremor-induced jitter; adjustable `enter`/`exit` thresholds prevent accidental triggers.
- **Clear Tracking-Loss & Permission Feedback:** Plain-language, non-technical messages explaining camera denial, low lighting, or lost hand visibility.

## 5. User Testing Requirement
Before publishing any accessibility claims, validate Accessibility Mode with real users across varied motor and visual profiles (not just automated axe/Lighthouse checks).

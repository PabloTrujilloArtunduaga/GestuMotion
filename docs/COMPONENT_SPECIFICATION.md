# Component Specification

Reusable Optical Bench UI primitives (`src/components/`). Every component must support keyboard navigation, visible `:focus-visible` rings, semantic HTML, and `prefers-reduced-motion`.

| Component | Key Props | States | Keyboard & ARIA |
|---|---|---|---|
| `Button` | `variant` (`primary` \| `secondary` \| `ghost` \| `danger`), `size`, `loading`, `disabled` | default, hover, active, focus, disabled, loading | Native `<button>`, `aria-busy` on loading |
| `TallyIndicator` | `status` (`off` \| `initializing` \| `live` \| `low_confidence` \| `error`), `label` | color + dot + explicit text label | `role="status"`, `aria-live="polite"` |
| `ModalityToggle` | `modality`, `active`, `loading`, `onToggle` | off, loading, on, disabled | `aria-pressed`, Space/Enter toggle |
| `ThresholdSlider` | `label`, `value`, `min`, `max`, `step`, `unit`, `onChange` | default, focus, dragging, disabled | Native `<input type="range">`, arrow keys, live tabular readout |
| `ConfidenceMeter` | `score` (`0..1`), `enter`, `exit`, `state` | idle, candidate, active, cooldown | `role="meter"`, `aria-valuenow/min/max`; threshold ticks drawn directly |
| `TelemetryBar` | `inferFps`, `renderFps`, `latencyMs`, `delegate`, `mirror` | normal, warning (amber), degraded | `tabular-nums`, updates ≤ 4 Hz to prevent screen-reader spam (`aria-live="off"`) |
| `InspectorRail` | `open`, `title`, `onClose`, `children` | open, collapsed, mobile drawer | `Escape` closes drawer; focus returns to trigger |
| `StageOverlay` | `kind` (`onboarding` \| `loading` \| `no_camera` \| `error`), `title`, `actions` | contextual overlay inside stage | Focus moves cleanly to primary action when user-opened |
| `EventLogList` | `events`, `filter`, `paused` | streaming, paused, empty | Virtualized/capped (max 200 entries), keyboard scrollable |

## Design Restraint Rules
- Do **not** wrap every control in a bordered card box; use spacing and single horizontal hairlines (`1px solid var(--gm-border-hairline)`).
- Keep minimum interactive hit target at **≥ 36px desktop**, **≥ 44px touch/Accessibility Mode**.

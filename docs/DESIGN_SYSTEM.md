# Design System

Exact tokens for the **Optical Bench** visual system. Implement as zero-runtime CSS Custom Properties in `src/styles/tokens.css`.

## 1. Color Palette (WCAG 2.2 AA Checked)

| Token | HEX | Role | Contrast Notes |
|---|---|---|---|
| `--gm-bg-canvas` | `#111214` | Primary app background / viewport matte | Base ground |
| `--gm-bg-surface` | `#181A1E` | Slim rails, inspector panels, modals | Subtle +4% step |
| `--gm-bg-elevated` | `#22252B` | Active controls, dropdowns, hover surface | Interactive layer |
| `--gm-border-hairline` | `#2C3038` | Structural dividers & viewfinder guides | Non-text UI boundary |
| `--gm-border-strong` | `#434956` | Focused inputs, active tabs | ≥ 3:1 against canvas |
| `--gm-ink-primary` | `#EDEFF2` | Primary headings, labels, values | ~15.4:1 on canvas |
| `--gm-ink-secondary` | `#A2AAB6` | Body copy, descriptions | ~7.6:1 on canvas |
| `--gm-ink-muted` | `#747C8A` | Micro-labels, inactive icons (large/secondary only) | ~4.2:1 (raise to secondary for small body text) |
| `--gm-accent-signal` | `#E85D3F` | Active gesture, primary CTA, camera-live tally | ~5.4:1 on `#111214` |
| `--gm-accent-lock` | `#2FA89B` | High tracking confidence, calibrated/ready state | ~6.4:1 on `#111214` |
| `--gm-accent-warn` | `#D99B26` | Low confidence, degraded FPS, caution | ~7.9:1 on `#111214` |
| `--gm-accent-error` | `#E05252` | Tracking error, permission denied, destructive action | ~5.1:1 on `#111214` |

*(Note: Never convey status by color alone—pair every status color with an icon or explicit text label.)*

## 2. Typography (2 Families Only)

- **Display & UI:** `Space Grotesk` (geometric grotesque with technical poise; self-host WOFF2).
- **Telemetry & Code:** `JetBrains Mono` (tabular numerals for zero-jitter FPS, coordinates, gesture IDs).

| Token | Size / Line-Height | Weight | Usage |
|---|---|---|---|
| `--gm-text-display` | `clamp(2rem, 3.6vw, 3.25rem) / 1.08` | 500 | Landing title |
| `--gm-text-h1` | `1.5rem / 1.2` | 500 | View header |
| `--gm-text-h2` | `1.125rem / 1.3` | 500 | Panel / section heading |
| `--gm-text-body` | `0.9375rem / 1.5` | 400 | Prose & instructions |
| `--gm-text-ui` | `0.8125rem / 1.35` | 500 | Controls, rail labels |
| `--gm-text-mono` | `0.75rem / 1.4` | 400 (`tabular-nums`) | Telemetry, coordinates, event log |

## 3. Spacing, Radius & Layout Grid
- **Spacing Scale:** `4px` base unit (`--gm-s1: 4px`, `s2: 8px`, `s3: 12px`, `s4: 16px`, `s5: 24px`, `s6: 32px`, `s7: 48px`).
- **Radius Rules:** Crisp optical hardware corners — `--gm-r-none: 0px` (viewport edges), `--gm-r-sm: 4px` (buttons, inputs, tags), `--gm-r-md: 8px` (drawers, modals). **No** bubbly `16px–24px` rounded card stacks.
- **Layout Grid:** Full-bleed viewport (`100dvh`) CSS Grid: `48px` top command bar | `1fr` primary canvas stage | optional `280–320px` collapsible right inspector | `32px` bottom telemetry rail.

## 4. Surfaces, Iconography & States
- **Elevation:** Flat hierarchy defined by tonal surface steps (`canvas` → `surface` → `elevated`) and `1px` hairlines. Avoid drop shadows except on floating menus/modals.
- **Iconography:** Monoline `1.5px` stroke geometric icons (`lucide-react` optional, minimal subset).
- **Focus State:** Mandatory `2px solid #EDEFF2` with `2px` offset (`:focus-visible`) on every interactive element.
- **Hover / Active:** Subtle tonal step to `--gm-bg-elevated`; active buttons depress cleanly (`scale(0.98)`).
- **Loading / Empty / Error:** Explicit, calm inline states inside the stage area (e.g., calibration reticle loading progress, clear "No Camera Connected — Keyboard Mode Active" panel, recoverable error notice with Retry).

## 5. Responsive Breakpoints
- **Desktop (`>= 1024px`):** Side-by-side canvas stage + collapsible right inspector rail.
- **Tablet (`768px–1023px`):** Full-width stage + slide-over inspector drawer.
- **Mobile (`< 768px`):** Stacked portrait canvas stage + bottom action sheet (larger ≥ 44px touch targets).

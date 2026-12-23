# Testing Strategy

Automated tests must **never** require a physical webcam. Use deterministic synthetic/recorded landmark fixtures for unit and integration tests.

## 1. Test Pyramid

| Layer | Tool | Scope | Webcam Required? |
|---|---|---|---|
| **Unit Tests** | **Vitest** | Landmark normalization, One Euro filter, finger curl/angle math, static pose scorers, dynamic motion ring buffer, hysteresis state machine, `ActionMapper`, schema validation | **No** (synthetic JSON fixtures) |
| **Integration Tests** | **Vitest** | Worker RPC mock + backpressure drop logic, `InteractionEventBus` delivery & cancellation, `ExperienceRegistry` lifecycle & cleanup, IndexedDB persistence | **No** |
| **End-to-End Tests** | **Playwright** | Landing → Launch, camera permission denied → No-Camera Mode, fake stream start/stop, experience switching, settings persistence, keyboard-only navigation | **No** (Chromium fake media flags) |
| **Accessibility Tests** | **`@axe-core/playwright`** | Automated WCAG 2.2 AA scan across all views, focus order, contrast, reduced-motion checks | **No** |
| **Performance Tests** | **Playwright / PerfObserver** | Model load time, inference vs render FPS telemetry accuracy, heap/memory stability over 5-min synthetic run, `ImageBitmap` leak detection | **No** (plus optional real-device matrix) |
| **Visual QA** | **Playwright Screenshots** | Desktop (1440×900), Tablet (768×1024), Mobile (390×844); empty, loading, error, and active states | **No** |

## 2. Synthetic Landmark Fixture Strategy
Store compact JSON sequences in `src/gesture/__fixtures__/`:
- `open_palm_steady.json`, `pinch_hold_release.json`, `fist_to_palm_transition.json`
- `jittery_pinch_noise.json` (validates One Euro smoothing & zero flicker release)
- `swipe_left_fast.json`, `two_hand_spread.json`, `tracking_loss_mid_grab.json`

## 3. Manual Real-Hardware Checklist (Pre-Release)
Verify across at least one low-end, one mid-range, and one mobile browser:
- Bright daylight vs dim indoor vs backlit lighting.
- Camera unplug / permission revocation mid-session.
- Multi-person background rejection.
- Sustained 10-minute session confirming stable memory and no thermal throttling cliff.

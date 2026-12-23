# Risks and Limitations

| ID | Risk / Limitation | Impact | Likelihood | Concrete Mitigation |
|---|---|---|---|---|
| **R-01** | **Unintended Triggers ("Midas Touch")** | High | High | Hysteresis (`enter`/`exit`), `debounceMs`, `cooldownMs`, explicit clutch/mode toggle, dwell option. |
| **R-02** | **Arm Fatigue ("Gorilla Arm")** | Medium | High | Prefer low-elevation wrist/finger movements, short sessions, head/keyboard/pointer alternatives. |
| **R-03** | **Lighting / Occlusion / Backlight** | High | High | Calibration framing guide, confidence dimming, tracking-loss cancellation, No-Camera fallback. |
| **R-04** | **Monocular RGB Depth Ambiguity** | Medium | High | Never claim metric 3D distance; use relative palm-scaled coordinates and smooth Z damping. |
| **R-05** | **`ImageBitmap` / GPU Memory Leaks** | Critical | Medium | Mandatory `frame.close()` in worker `finally`, `.dispose()` on Three.js unmount, 10-min perf test. |
| **R-06** | **Main-Thread Jank from React Renders** | High | Medium | Zero React state updates per raw landmark frame; ring buffers + ≤10 Hz Zustand HUD adapter. |
| **R-07** | **Low-End Hardware Slowdown** | Medium | High | Modular lazy-loaded models, adaptive resolution step-down, CPU delegate fallback. |
| **R-08** | **Third-Party Code License Ambiguity** | High | Low | Never copy code from unlicensed repos (`GestureLab`, `object-pick-with-hands`, `gesture-3d-studio`, `Gesture-Particles`). Include Apache-2.0 notice for MediaPipe. |
| **R-09** | **Accessibility Over-Claiming** | High | Low | Explicit non-clinical disclaimer, WCAG 2.2 AA parity, keyboard/pointer always available, user testing required. |
| **R-10** | **Safari `OffscreenCanvas` / WebGL Limits** | Medium | Medium | Runtime capability probe + automatic fallback to CPU delegate and single active WebGL context. |
| **R-11** | **Model Bundle Size (First Load)** | Medium | Medium | Lazy-load `face`/`pose` models; cache via optional Service Worker; clear download progress indicator. |
| **R-12** | **Corrupt / Malicious Local `.glb` Import** | Medium | Low | Extension/size check (≤ 25 MB), isolated `ExperienceErrorBoundary`, zero external texture fetches. |

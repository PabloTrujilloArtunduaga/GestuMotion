# Browser Compatibility

## 1. Platform Support Matrix (2026)

| Capability | Chrome / Edge (Desktop) | Firefox (Desktop) | Safari (macOS 16.4+ / iOS 16.4+) | Fallback Strategy |
|---|---|---|---|---|
| **WebRTC `getUserMedia`** | Full (HTTPS/localhost) | Full (HTTPS/localhost) | Full (HTTPS/localhost) | No-Camera / Keyboard Mode |
| **Web Workers (ES Modules)** | Full | Full (114+) | Full (15+) | Graceful error notice |
| **`OffscreenCanvas` + WebGL2** | Full (69+) | Full (105+) | Full (16.4+) | Fallback to CPU delegate or throttled main-thread |
| **WebAssembly + SIMD** | Full | Full | Full | Standard WASM path |
| **MediaPipe `GPU` Delegate** | Full | Good (driver dependent) | Good (iOS thermals vary) | Auto-fallback to `CPU` delegate |
| **WebGPU (Optional)** | Full (113+) | Win 141+, macOS Apple Silicon 145+; Linux/Android partial | Default in Safari 26+ | **Strictly optional**; WebGL2 is baseline |
| **IndexedDB & LocalStorage** | Full | Full | Full (7-day ITP eviction if non-PWA) | In-memory session fallback |
| **Service Worker (Offline)** | Full | Full | Full | Online static load |

## 2. Known Browser Quirks
- **Safari / iOS:** Autoplay requires `playsInline`, `muted`, and `autoplay` attributes on the hidden `<video>` element. Heavy simultaneous WebGL contexts can trigger context eviction; dispose unused scenes aggressively.
- **Firefox Linux:** WebGPU remains behind flags/progressive rollout; rely on WebGL2 baseline.
- **Chromium Permissions:** Incognito mode may block persistent storage quotas; catch `QuotaExceededError` gracefully.
- **All Browsers:** Background tabs throttle `requestAnimationFrame`. Listen to `visibilitychange` to pause inference and cancel active transient gestures cleanly.

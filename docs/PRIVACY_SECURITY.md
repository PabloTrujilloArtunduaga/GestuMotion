# Privacy & Security Architecture

## 1. Zero-Upload Guarantee
- **Camera frames never leave the device.** No video, audio, snapshots, or landmark telemetry are transmitted to any server, analytics provider, or external API.
- **No biometric identification:** GestuMotion never identifies users, tracks faces across sessions, or infers emotions/psychological state.
- **Explicit permission:** Camera access is requested **only** after the user clicks **Enable Camera**. Audio tracks (`audio: false`) are never requested.

## 2. Self-Hosted Assets vs Remote Inference
It is vital to clearly distinguish:
- **Static Asset Download (Allowed):** Fetching the app's own self-hosted WASM runtime (`public/wasm/`) and `.task` weights (`public/models/`) from the static origin (cached locally).
- **Remote Inference (Forbidden):** Sending user camera frames or landmarks to a third-party server for processing.

Self-hosting eliminates runtime dependencies on `cdn.jsdelivr.net` or `storage.googleapis.com` and improves privacy transparency.

## 3. Camera Lifecycle & Visual State
- **Active Hardware Indicator:** Whenever a `MediaStream` is live, the UI displays an unmistakable **CAM LIVE** tally indicator (`#E85D3F`).
- **Immediate Cleanup:** Clicking **Stop**, switching off camera, or revoking permission immediately stops every `MediaStreamTrack` (`track.stop()`), releasing the physical webcam LED.
- **Permission Revocation:** Listen to `track.onended` and Permissions API changes to transition cleanly to No-Camera Mode.

## 4. Local Data & Biometric Privacy
- Custom gesture recordings store **normalized landmark coordinates only**, never video clips or still frames.
- Users can inspect storage usage, export JSON configs, and wipe everything via **Settings → Delete All Local Data**.
- No footage is recorded by default (PNG export in Air Canvas is explicit user action only).

## 5. Frontend Security Controls
- **HTTPS Requirement:** `getUserMedia` requires a secure context (`https://` or `localhost`).
- **Content Security Policy (CSP):** Implemented in Phase 7 as `default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` (self-hosted WASM); `style-src 'self' 'unsafe-inline'` (inline style attributes); `img-src 'self' blob: data:`; `font-src 'self' data:` (Vite inlines small font subsets); `media-src 'self' blob:`; `connect-src 'self' data:` (`data:` is only for embedded `.gltf` buffers, never network); `worker-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'none'`; `frame-ancestors 'none'`.
  - **Where it is served:** `vite.config.ts` sets it (with `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`) on the preview server; `public/_headers` supplies it for Netlify and Cloudflare Pages; `vercel.json` supplies it for Vercel; a build-only CSP meta tag in `dist/index.html` covers hosts that cannot set headers. Keep all copies in sync.
  - **Verification:** `npm run test:production` checks the headers, watches for `securitypolicyviolation` events across views, and confirms the self-hosted WASM model goes live under the policy.
- **Safe Local File Imports (`.glb`/`.gltf` & JSON):** Validate file extensions, enforce max file size (e.g., 25 MB for `.glb`), parse JSON configs against strict schema validation before updating store or IndexedDB.
- **Dependency Hygiene:** `npm audit` reports 0 vulnerabilities at Phase 7 release; source maps are not generated in production and the build script fails if any `.map` file appears in `dist/`.

## 6. Offline Cache Privacy (Phase 7)
- **Opt-in only:** Nothing is registered or cached until the user turns on **Settings → Privacy & Local Data → Offline cache** (default off).
- **Scope:** The Service Worker (`public/sw.js`) handles only same-origin `GET` requests and caches only the files listed in `dist/sw-manifest.json`: the app shell, bundled JS/CSS/fonts, self-hosted WASM, and the three `.task` models (~46 MB). It ignores camera streams, landmark data, and other origins.
- **Fetch policy:** Navigation requests use network-first with the cached `index.html` as fallback; cached assets are served cache-first with `ignoreVary` so module requests work despite `Vary: Origin`.
- **Removal:** Turning the toggle off unregisters the worker and deletes the `gestumotion-offline-*` caches. **Delete All Local Data** also disables and deletes the offline cache.
- **Limits:** The cache stays on the user's device and can also be cleared through the browser's site-data controls. As with any client-side policy, CSP is defense in depth and cannot control browser extensions.

## 7. Phase 7 Privacy & Security Review
- Camera permission is requested only on an explicit button click; `audio: false` is always used; `Permissions-Policy` limits camera to the same origin and blocks microphone and geolocation.
- The vision worker rejects any `fetch` that does not target the app's own origin; smoke and production tests confirm zero external requests.
- `THIRD_PARTY_NOTICES.md` records licenses for MediaPipe (Apache-2.0) and all other runtime dependencies; application code is original work, with no code copied from unlicensed repositories.
- Static-host header files (`_headers`, `vercel.json`) were not tested on a live host at release; check response headers once after the first deploy.

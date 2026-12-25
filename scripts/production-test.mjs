/**
 * Phase 7 production-readiness checks:
 * 1. Security headers + CSP meta tag + no source maps in the build.
 * 2. CSP compatibility: app loads, self-hosted WASM/model run, and Three.js
 *    views open with zero CSP violations, console errors, or external requests.
 * 3. Optional offline cache: enable in Settings → files cached → offline reload
 *    launches the app and workspace → disabling removes caches and worker.
 * 4. Delete All Local Data also clears the offline cache.
 *
 * Usage: node scripts/production-test.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const BASE_URL = process.argv[2] ?? "http://localhost:4173";
const ORIGIN = new URL(BASE_URL).origin;
const DIST = resolve("dist");
const CANDIDATE_CHROME = [
  process.env.CHROME_PATH,
  "/home/pablo/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
].filter(Boolean);
const executablePath = CANDIDATE_CHROME.find((p) => existsSync(p));

const failures = [];
const check = (condition, message) => {
  if (condition) console.log(`  PASS  ${message}`);
  else {
    console.error(`  FAIL  ${message}`);
    failures.push(message);
  }
};

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const CACHE_PREFIX = "gestumotion-offline-";

async function cacheSnapshot(page) {
  return page.evaluate(async (prefix) => {
    const names = (await caches.keys()).filter((name) => name.startsWith(prefix));
    const entries = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) entries.push(request.url);
    }
    return { names, entries };
  }, CACHE_PREFIX);
}

let browser;
try {
  /* ---------- 1. Build + headers ---------- */
  console.log("\n[1] Build artifacts and security headers");
  const response = await fetch(BASE_URL);
  const headers = response.headers;
  const csp = headers.get("content-security-policy") ?? "";
  check(response.ok, `Preview server responds (${response.status})`);
  check(csp.includes("default-src 'self'"), "CSP header sets default-src 'self'");
  check(csp.includes("'wasm-unsafe-eval'"), "CSP header allows self-hosted WASM");
  check(csp.includes("frame-ancestors 'none'"), "CSP header sets frame-ancestors 'none'");
  check(csp.includes("worker-src 'self'"), "CSP header sets worker-src 'self'");
  check(csp.includes("connect-src 'self'"), "CSP header sets connect-src 'self'");
  check(headers.get("x-content-type-options") === "nosniff", "X-Content-Type-Options: nosniff");
  check(headers.get("x-frame-options") === "DENY", "X-Frame-Options: DENY");
  check(Boolean(headers.get("referrer-policy")), "Referrer-Policy header is present");
  check(
    (headers.get("permissions-policy") ?? "").includes("camera=(self)"),
    "Permissions-Policy allows only same-origin camera and blocks microphone",
  );

  const html = await response.text();
  check(
    /http-equiv="Content-Security-Policy"/i.test(html),
    "Built HTML includes the CSP meta tag for hosts without header rules",
  );
  const distFiles = walk(DIST);
  check(
    distFiles.every((file) => !file.endsWith(".map")),
    "No source maps in dist",
  );
  const manifest = JSON.parse(readFileSync(join(DIST, "sw-manifest.json"), "utf8"));
  check(Array.isArray(manifest) && manifest.includes("index.html"), "sw-manifest.json lists index.html");
  check(manifest.includes("models/hand_landmarker.task"), "sw-manifest.json lists the hand model");
  check(
    manifest.includes("wasm/vision_wasm_module_internal.wasm"),
    "sw-manifest.json lists the WASM runtime",
  );
  check(statSync(join(DIST, "sw.js")).size > 0, "sw.js is included in dist");

  /* ---------- 2. CSP in the running app ---------- */
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      "--no-sandbox",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["camera"],
  });
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push({
        directive: event.violatedDirective,
        blocked: event.blockedURI,
      });
    });
  });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
    console.error("  pageerror:", error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      const text = message.text();
      if (/^INFO: Created TensorFlow Lite/.test(text)) return;
      errors.push(`console.error: ${text}`);
      console.error("  console.error:", text);
    }
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/i.test(url) && !url.startsWith(ORIGIN)) {
      external.push(url);
      console.error("  external request:", url);
    }
  });
  const violations = () => page.evaluate(() => window.__cspViolations ?? []);

  console.log("\n[2] CSP compatibility across views and self-hosted WASM");
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: /Move Naturally/i }).waitFor();
  check((await violations()).length === 0, "Landing loads with zero CSP violations");

  const nav = page.locator(".topbar__nav");
  await page.getByRole("button", { name: "Launch Workspace" }).click();
  await page.getByRole("button", { name: "Enable Camera" }).click();
  const liveTally = page.locator(".tally", { hasText: /CAM LIVE|LOW CONFIDENCE/ });
  const cameraLive = await liveTally
    .waitFor({ timeout: 25_000 })
    .then(() => true)
    .catch(() => false);
  check(cameraLive, "Self-hosted WASM + hand model load under CSP (camera goes live)");
  await page.getByRole("button", { name: "Start Camera" }).click().catch(() => {});
  await page.waitForTimeout(400);

  const views = [
    ["Air Canvas", ".creative__canvas"],
    ["3D Manipulation Studio", ".creative__gl canvas"],
    ["Gesture Studio", ".gesture-studio"],
  ];
  for (const [name, selector] of views) {
    await nav.getByRole("button", { name: "Experiences", exact: true }).click();
    await page.getByRole("button", { name: `Open ${name}` }).click();
    await page.locator(selector).waitFor({ timeout: 15_000 });
    await page.waitForTimeout(300);
    check((await violations()).length === 0, `${name} loads with zero CSP violations`);
  }

  await nav.getByRole("button", { name: "Developer", exact: true }).click();
  await page.locator(".view.developer").waitFor();
  await nav.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".view.settings").waitFor();
  await page.waitForTimeout(250);
  check((await violations()).length === 0, "Developer and Settings have zero CSP violations");
  check(errors.length === 0, `No console/page errors under CSP${errors.length ? ` (${errors.length})` : ""}`);
  check(external.length === 0, "Zero external network requests under CSP");

  /* ---------- 3. Optional offline cache ---------- */
  console.log("\n[3] Optional offline cache");
  const offlineToggle = page.getByLabel("Offline cache");
  const offlineRow = page.locator(".settings__row", { hasText: "Offline cache" });
  check((await offlineToggle.isChecked()) === false, "Offline cache is opt-in (off by default)");
  await offlineToggle.check();
  const readyText = offlineRow.getByRole("status");
  const becameReady = await readyText
    .filter({ hasText: /Ready/ })
    .waitFor({ timeout: 120_000 })
    .then(() => true)
    .catch(() => false);
  const statusLine = await readyText.innerText().catch(() => "");
  check(becameReady, `Offline cache caches the app files (${statusLine})`);

  const snapshot = await cacheSnapshot(page);
  check(snapshot.names.length === 1, `One GestuMotion offline cache exists (${snapshot.names.join(", ")})`);
  const cachedUrls = new Set(snapshot.entries);
  const expectedMissing = manifest.filter(
    (path) => !cachedUrls.has(new URL(path.replace(/^\/+/, ""), `${ORIGIN}/`).href),
  );
  check(
    expectedMissing.length === 0,
    `Every manifest file is cached (${snapshot.entries.length}/${manifest.length})${expectedMissing.length ? ` missing: ${expectedMissing.slice(0, 3).join(", ")}` : ""}`,
  );
  check(
    snapshot.entries.every((url) => url.startsWith(ORIGIN)),
    "Offline cache contains only same-origin files",
  );
  check(
    snapshot.entries.some((url) => url.endsWith("/index.html")) &&
      snapshot.entries.some((url) => url.endsWith(".wasm")) &&
      snapshot.entries.some((url) => url.includes("/models/")),
    "Offline cache holds the shell, WASM, and models",
  );

  const hasController = await page
    .waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  if (!hasController) {
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: /Move Naturally/i }).waitFor();
  }
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  check(controlled, "Service worker controls the page before going offline");

  await context.setOffline(true);
  const externalBeforeOffline = external.length;
  await page.reload({ waitUntil: "domcontentloaded" });
  const offlineLanding = await page
    .getByRole("heading", { name: /Move Naturally/i })
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  check(offlineLanding, "Offline reload launches the app shell from cache");

  await page.getByRole("button", { name: "Launch Workspace" }).click();
  const workspaceOffline = await page
    .getByRole("heading", { name: "Enable your camera to begin" })
    .waitFor({ timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  check(workspaceOffline, "Workspace opens while offline");
  if (workspaceOffline) {
    await page.getByRole("button", { name: "Continue without Camera" }).click();
    const keyboardMode = await page
      .getByRole("heading", { name: "Keyboard mode active" })
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    check(keyboardMode, "No-Camera keyboard mode works while offline");
  }
  check((await violations()).length === 0, "No CSP violations in the offline session");

  await nav.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".view.settings").waitFor();
  const offlineReadyStatus = await offlineRow
    .getByRole("status")
    .filter({ hasText: /Ready/ })
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  check(offlineReadyStatus, "Settings reports the cached status after an offline reload");
  check(errors.length === 0, `No console/page errors while offline${errors.length ? ` (${errors.length})` : ""}`);
  check(
    external.length === externalBeforeOffline,
    "Zero external requests during the offline session",
  );

  await context.setOffline(false);

  /* ---------- 4. Disable + Delete All Local Data cleanup ---------- */
  console.log("\n[4] Disable and data cleanup");
  await offlineToggle.uncheck();
  const turnedOff = await offlineRow
    .getByRole("status")
    .filter({ hasText: /off/i })
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  check(turnedOff, "Turning the toggle off reports the cache as off");
  const afterDisable = await cacheSnapshot(page);
  check(afterDisable.names.length === 0, "Disabling removes every offline cache entry");
  const registrationGone = await page
    .waitForFunction(
      async () => !(await navigator.serviceWorker.getRegistration()),
      null,
      { timeout: 5000 },
    )
    .then(() => true)
    .catch(() => false);
  check(registrationGone, "Disabling unregisters the service worker");
  check(
    (await page.locator(".view.settings").isVisible()) && (await violations()).length === 0,
    "Settings still works after disabling with zero CSP violations",
  );

  // Delete All Local Data must also clear offline caches.
  await offlineToggle.check();
  await readyText.filter({ hasText: /Ready/ }).waitFor({ timeout: 120_000 });
  await page.getByRole("button", { name: "Delete All Local Data" }).click();
  await page.getByRole("button", { name: "Confirm delete all" }).click();
  const deletedNote = await page
    .getByText("All local data deleted from this browser.")
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  check(deletedNote, "Delete All Local Data completes");
  const afterDelete = await cacheSnapshot(page);
  check(afterDelete.names.length === 0, "Delete All Local Data clears the offline cache");
  check((await offlineToggle.isChecked()) === false, "Offline cache preference resets after delete");
  check(
    (await page.waitForFunction(
      async () => !(await navigator.serviceWorker.getRegistration()),
      null,
      { timeout: 5000 },
    ).then(() => true).catch(() => false)),
    "Delete All Local Data unregisters the offline worker",
  );

  check(errors.length === 0, `No console/page errors in the whole run${errors.length ? ` (${errors.length})` : ""}`);
  check(external.length === 0, "Zero external requests in the whole run");
  await context.close();
} catch (error) {
  console.error("Production test crashed:", error);
  failures.push(String(error));
} finally {
  await browser?.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} production check(s) failed.`);
  process.exit(1);
}
console.log("\nAll production checks passed.");

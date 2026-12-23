/**
 * Phase 1 smoke test: verifies the shell, camera-denied fallback, and the live
 * hand-tracking pipeline in headless Chromium (fake camera, no physical webcam).
 *
 * Usage: node scripts/smoke-test.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE_URL = process.argv[2] ?? "http://localhost:4173";
const OUT_DIR = resolve("test-results");
mkdirSync(OUT_DIR, { recursive: true });

const CANDIDATE_CHROME = [
  process.env.CHROME_PATH,
  "/home/pablo/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
].filter(Boolean);
const executablePath = CANDIDATE_CHROME.find((p) => existsSync(p));

const failures = [];
const check = (condition, message) => {
  if (condition) {
    console.log(`  PASS  ${message}`);
  } else {
    console.error(`  FAIL  ${message}`);
    failures.push(message);
  }
};

async function launch(extraArgs) {
  return chromium.launch({
    headless: true,
    executablePath,
    args: ["--no-sandbox", ...extraArgs],
  });
}

function watchPage(page, label) {
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
    console.error(`[${label}] pageerror:`, error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
      console.error(`[${label}] console.error:`, message.text());
    }
  });
  return errors;
}

async function flowCameraDenied() {
  console.log("\n[1] Camera denied → No-Camera fallback");
  const browser = await launch(["--deny-permission-prompts"]);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = watchPage(page, "denied");

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.screenshot({ path: `${OUT_DIR}/01-landing.png` });
  check(await page.getByRole("heading", { name: /Move Naturally/i }).isVisible(), "Landing renders");

  await page.getByRole("button", { name: "Launch Workspace" }).click();
  await page.getByRole("heading", { name: "Enable your camera to begin" }).waitFor({ timeout: 5000 });
  await page.screenshot({ path: `${OUT_DIR}/02-workspace-onboarding.png` });
  check(true, "Workspace shows onboarding overlay before camera permission");

  await page.getByRole("button", { name: "Enable Camera" }).click();
  const errorOverlay = page.getByRole("heading", { name: "Camera unavailable" });
  const noCameraOverlay = page.getByRole("heading", { name: "Keyboard mode active" });
  await Promise.race([
    errorOverlay.waitFor({ timeout: 8000 }),
    noCameraOverlay.waitFor({ timeout: 8000 }),
    page.waitForTimeout(8000).then(() => {
      throw new Error("Camera denial produced no overlay within 8s");
    }),
  ]).catch((err) => console.error("  note:", err.message));

  if (await errorOverlay.isVisible().catch(() => false)) {
    check(true, "Camera denial shows clear recoverable error overlay");
    await page.getByRole("button", { name: "Continue without Camera" }).last().click();
  }
  await noCameraOverlay.waitFor({ timeout: 3000 }).catch(() => {});
  check(await noCameraOverlay.isVisible().catch(() => false), "No-Camera / keyboard mode is reachable");
  await page.screenshot({ path: `${OUT_DIR}/03-workspace-no-camera.png` });

  // Keyboard navigation: Tab moves focus to an interactive control
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.tagName ?? "");
  check(["BUTTON", "INPUT", "SELECT", "A"].includes(focused), "Keyboard focus reaches a control");

  check(errors.length === 0, `No console/page errors in denied flow${errors.length ? ` (${errors.length})` : ""}`);
  await browser.close();
}

async function flowFakeCamera() {
  console.log("\n[2] Fake camera → worker + model + gesture pipeline");
  const browser = await launch([
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ]);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["camera"],
  });
  const page = await context.newPage();
  const errors = watchPage(page, "camera");

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Launch Workspace" }).click();
  await page.getByRole("button", { name: "Enable Camera" }).click();

  // Wait until tracking is live (tally leaves INITIALIZING) — model loads in the worker.
  const liveTally = page.locator(".tally", { hasText: /CAM LIVE|LOW CONFIDENCE/ });
  const failed = page.getByRole("heading", { name: "Camera unavailable" });
  const outcome = await Promise.race([
    liveTally.waitFor({ timeout: 30000 }).then(() => "live"),
    failed.waitFor({ timeout: 30000 }).then(() => "error"),
  ]).catch(() => "timeout");
  if (outcome !== "live") {
    const bodyText = await page.locator("body").innerText();
    console.error("  overlay/state text:", bodyText.slice(0, 700));
  }
  check(outcome === "live", `Hand tracking pipeline reaches live state (outcome: ${outcome})`);

  // Let the worker run a few frames and telemetry update (≤ 4 Hz).
  await page.waitForTimeout(4000);
  const telemetry = await page.locator(".telemetry").innerText();
  console.log("  telemetry:", telemetry.replace(/\s+/g, " "));
  await page.screenshot({ path: `${OUT_DIR}/04-workspace-live.png` });

  // Confirm the model loaded from the app's own origin in the Vision worker.
  await page.getByRole("button", { name: "Developer" }).click();
  await page.waitForTimeout(1500);
  const devText = await page.locator(".view.developer").innerText();
  check(/Model (GPU|CPU)/.test(devText), "Developer Playground reports model delegate");
  check(/event log/i.test(devText), "Developer Playground renders event log pane");
  await page.screenshot({ path: `${OUT_DIR}/05-developer.png` });

  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(400);
  const settingsText = await page.locator(".view.settings").innerText();
  check(/WebGL2|No WebGL2/.test(settingsText), "Settings renders capability readout");
  await page.screenshot({ path: `${OUT_DIR}/06-settings.png` });

  // Stop camera: hardware track must be released and tally returns to CAM OFF.
  await page.getByRole("button", { name: "Stop Camera" }).click();
  await page.locator(".tally", { hasText: "CAM OFF" }).waitFor({ timeout: 4000 });
  check(true, "Stop Camera releases the stream and tally returns to CAM OFF");

  check(errors.length === 0, `No console/page errors in camera flow${errors.length ? ` (${errors.length})` : ""}`);
  await browser.close();
}

try {
  await flowCameraDenied();
  await flowFakeCamera();
} catch (error) {
  console.error("Smoke test crashed:", error);
  failures.push(String(error));
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");

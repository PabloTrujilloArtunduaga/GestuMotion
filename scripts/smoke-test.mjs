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
  const external = [];
  const origin = new URL(BASE_URL).origin;
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
    console.error(`[${label}] pageerror:`, error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      const text = message.text();
      // MediaPipe's TFLite runtime prints this informational line at error level on CPU fallback.
      if (/^INFO: Created TensorFlow Lite/.test(text)) return;
      errors.push(`console.error: ${text}`);
      console.error(`[${label}] console.error:`, text);
    }
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/i.test(url) && !url.startsWith(origin)) {
      external.push(url);
      console.error(`[${label}] external request: ${url}`);
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      console.error(`[${label}] HTTP ${response.status()}: ${response.url()}`);
    }
  });
  return { errors, external };
}

async function flowCameraDenied() {
  console.log("\n[1] Camera denied → No-Camera fallback");
  const browser = await launch(["--deny-permission-prompts"]);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const { errors, external } = watchPage(page, "denied");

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
  check(external.length === 0, "Zero external network requests (denied flow)");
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
  const { errors, external } = watchPage(page, "camera");
  const modelRequests = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/models/")) modelRequests.push(url);
  });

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

  // Face/Pose models must stay lazy: no request until the toggles are clicked.
  const optionalModelsRequested = () =>
    modelRequests.some((url) => url.includes("face_landmarker") || url.includes("pose_landmarker"));
  check(!optionalModelsRequested(), "Face and Pose models are not fetched before their toggles turn on");

  const workspace = page.locator(".view.workspace");
  const faceToggle = page.locator(".modality-toggle", { hasText: "Face" }).first();
  const poseToggle = page.locator(".modality-toggle", { hasText: "Pose" }).first();
  await faceToggle.click();
  await page.waitForFunction(
    () => {
      const button = [...document.querySelectorAll(".modality-toggle")].find((el) =>
        el.textContent?.includes("Face"),
      );
      return button && button.getAttribute("aria-busy") !== "true" && button.getAttribute("aria-pressed") === "true";
    },
    null,
    { timeout: 45000 },
  );
  const faceText = await workspace.innerText();
  check(/Face model failed/i.test(faceText) === false, "Face modality loads on demand in the worker");
  check(
    modelRequests.some((url) => url.includes("face_landmarker.task")),
    "Face model was requested from the app origin after enabling Face",
  );

  await poseToggle.click();
  await page.waitForFunction(
    () => {
      const button = [...document.querySelectorAll(".modality-toggle")].find((el) =>
        el.textContent?.includes("Pose"),
      );
      return button && button.getAttribute("aria-busy") !== "true" && button.getAttribute("aria-pressed") === "true";
    },
    null,
    { timeout: 45000 },
  );
  const poseText = await workspace.innerText();
  check(/Pose model failed/i.test(poseText) === false, "Pose modality loads on demand in the worker");
  check(
    modelRequests.some((url) => url.includes("pose_landmarker_lite.task")),
    "Pose Lite model was requested from the app origin after enabling Pose",
  );
  await page.screenshot({ path: `${OUT_DIR}/04b-workspace-modalities.png` });

  // Turn both off again; the worker closes the models.
  await faceToggle.click();
  await poseToggle.click();
  await page.waitForTimeout(400);
  check(
    (await faceToggle.getAttribute("aria-pressed")) === "false" &&
      (await poseToggle.getAttribute("aria-pressed")) === "false",
    "Face and Pose toggles turn off cleanly",
  );

  // Confirm the model loaded from the app's own origin in the Vision worker.
  await page.getByRole("button", { name: "Developer" }).click();
  await page.waitForTimeout(1500);
  const devText = await page.locator(".view.developer").innerText();
  check(/Model (GPU|CPU)/.test(devText), "Developer Playground reports model delegate");
  check(/event log/i.test(devText), "Developer Playground renders event log pane");

  // Synthetic fixture playback through the real engine, no camera.
  await page.locator('select[aria-label="Synthetic fixture"]').selectOption("pinch_hold_release");
  await page.getByRole("button", { name: "play", exact: true }).click();
  await page
    .locator(".event-log", { hasText: "GESTURE_COMPLETED" })
    .waitFor({ timeout: 8000 });
  const logText = await page.locator(".event-log").innerText();
  check(
    /GESTURE_STARTED/.test(logText) && /GESTURE_COMPLETED/.test(logText),
    "Fixture playback emits gesture start + completion events without a camera",
  );
  check(/Pinch/.test(logText), "Fixture playback resolves the pinch gesture");
  await page.getByRole("button", { name: "play", exact: true }).waitFor({ timeout: 8000 });
  check(true, "Fixture playback finishes and re-enables play");
  await page.screenshot({ path: `${OUT_DIR}/05-developer.png` });

  // Face fixture: neutral calibration, dead zone, then head tilt right.
  await page.locator('select[aria-label="Synthetic fixture"]').selectOption("head_tilt_deadzone");
  await page.getByRole("button", { name: "play", exact: true }).click();
  await page
    .locator(".event-log", { hasText: "Head Tilt Right" })
    .waitFor({ timeout: 12000 });
  await page.getByRole("button", { name: "play", exact: true }).waitFor({ timeout: 15000 });
  const headLog = await page.locator(".event-log").innerText();
  check(
    /Head Tilt Right/.test(headLog) && /GESTURE_STARTED/.test(headLog) && /GESTURE_COMPLETED/.test(headLog),
    "Head fixture calibrates, ignores dead-zone jitter, and completes a tilt",
  );

  // Pose fixture: arm raise cancels on visibility drop (never completes).
  await page.locator('select[aria-label="Synthetic fixture"]').selectOption("pose_arm_visibility_drop");
  await page.getByRole("button", { name: "play", exact: true }).click();
  await page.locator(".event-log", { hasText: "Arm Raise Left" }).waitFor({ timeout: 12000 });
  await page.getByRole("button", { name: "play", exact: true }).waitFor({ timeout: 15000 });
  const poseLog = await page.locator(".event-log").innerText();
  check(
    /Arm Raise Left/.test(poseLog) && /GESTURE_CANCELLED/.test(poseLog),
    "Pose fixture cancels an arm raise when wrist visibility drops",
  );
  await page.screenshot({ path: `${OUT_DIR}/05b-developer-face-pose.png` });

  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(400);
  const settingsText = await page.locator(".view.settings").innerText();
  check(/WebGL2|No WebGL2/.test(settingsText), "Settings renders capability readout");
  check(/Head Calibration/i.test(settingsText), "Settings shows the head calibration flow");
  check(/Dead zone/.test(settingsText), "Settings explains the head dead zone");
  await page.screenshot({ path: `${OUT_DIR}/06-settings.png` });

  // Fixture playback stopped the camera. Restart from the topbar, then stop cleanly.
  await page.getByRole("button", { name: "Start Camera" }).click();
  await liveTally.waitFor({ timeout: 30000 });
  check(true, "Camera restarts cleanly after fixture playback");
  await page.getByRole("button", { name: "Stop Camera" }).click();
  await page.locator(".tally", { hasText: "CAM OFF" }).waitFor({ timeout: 4000 });
  check(true, "Stop Camera releases the stream and tally returns to CAM OFF");

  check(errors.length === 0, `No console/page errors in camera flow${errors.length ? ` (${errors.length})` : ""}`);
  check(external.length === 0, "Zero external network requests (camera flow: WASM + model self-hosted)");
  await browser.close();
}

async function flowPhase4() {
  console.log("\n[3] Creative & spatial experiences (pointer / keyboard parity + WebGL cleanup)");
  const browser = await launch([]);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const gpu = { created: 0, deleted: 0 };
    window.__gmGpu = gpu;
    const origGet = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const ctx = origGet.call(this, type, ...args);
      if (ctx && typeof type === "string" && type.startsWith("webgl") && !this.__gmGpuCounted) {
        this.__gmGpuCounted = true;
        gpu.created += 1;
      }
      return ctx;
    };
    const proto = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
    if (proto) {
      for (const name of [
        "deleteBuffer",
        "deleteTexture",
        "deleteFramebuffer",
        "deleteRenderbuffer",
        "deleteProgram",
        "deleteVertexArray",
      ]) {
        const orig = proto[name];
        if (typeof orig === "function") {
          proto[name] = function (...args) {
            gpu.deleted += 1;
            return orig.apply(this, args);
          };
        }
      }
    }
  });
  const { errors, external } = watchPage(page, "phase4");
  const nav = page.locator(".topbar__nav");
  const openExperience = async (name) => {
    await nav.getByRole("button", { name: "Experiences", exact: true }).click();
    await page.getByRole("button", { name: `Open ${name}` }).click();
  };

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Experiences", exact: true }).first().click();
  await page.locator(".view.gallery").waitFor({ timeout: 5000 });
  const galleryText = await page.locator(".view.gallery").innerText();
  check(
    /Air Canvas/.test(galleryText) &&
      /3D Manipulation Studio/.test(galleryText) &&
      /Motion Playground/.test(galleryText),
    "Experience Gallery lists the Phase 4 experiences",
  );
  await page.screenshot({ path: `${OUT_DIR}/07-gallery.png` });

  // Air Canvas: pointer parity, undo/redo, keyboard shortcut, PNG export.
  await page.getByRole("button", { name: "Open Air Canvas" }).click();
  const airCanvas = page.locator(".creative__canvas");
  await airCanvas.waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  const box = await airCanvas.boundingBox();
  if (!box) throw new Error("Air Canvas has no bounding box");
  await page.mouse.move(box.x + 150, box.y + 150);
  await page.mouse.down();
  for (let i = 1; i <= 12; i += 1) {
    await page.mouse.move(box.x + 150 + i * 22, box.y + 180 + Math.sin(i / 2) * 46);
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  await page.waitForTimeout(150);
  check((await airCanvas.getAttribute("data-strokes")) === "1", "Air Canvas draws a pointer stroke");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  check((await airCanvas.getAttribute("data-strokes")) === "0", "Air Canvas undo removes the stroke");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  check((await airCanvas.getAttribute("data-strokes")) === "1", "Air Canvas redo restores the stroke");
  await page.keyboard.press("Control+z");
  const viaShortcut = (await airCanvas.getAttribute("data-strokes")) === "0";
  await page.keyboard.press("Control+Shift+z");
  check(viaShortcut, "Air Canvas Ctrl+Z undo shortcut works");
  await page.screenshot({ path: `${OUT_DIR}/08-air-canvas.png` });
  const airDownload = page.waitForEvent("download", { timeout: 5000 });
  await page.getByRole("button", { name: "Export PNG", exact: true }).click();
  const airFile = await airDownload;
  check(airFile.suggestedFilename() === "gestumotion-air-canvas.png", "Air Canvas exports a PNG download");

  // 3D Manipulation Studio: WebGL render, controls, safe local import, keyboard transforms.
  await openExperience("3D Manipulation Studio");
  const studioCanvas = page.locator(".creative__gl canvas");
  await studioCanvas.waitFor({ timeout: 15000 });
  await page.waitForTimeout(900);
  const studioText = await page.locator(".view.creative").innerText();
  check(/Pointer \/ keyboard/.test(studioText), "3D Studio renders with pointer/keyboard fallback");
  const gpu1 = await page.evaluate(() => window.__gmGpu);
  check(gpu1.created >= 1, "3D Studio creates a WebGL context");
  await page.getByRole("button", { name: "Faceted Cube", exact: true }).click();
  await page.getByRole("button", { name: "Rim", exact: true }).click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("+");
  await page.getByRole("button", { name: "Reset View", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/09-studio-3d.png` });

  const modelInput = page.locator('input[aria-label="Import local 3D model"]');
  await modelInput.setInputFiles({
    name: "external.gltf",
    mimeType: "model/gltf+json",
    buffer: Buffer.from(
      JSON.stringify({ asset: { version: "2.0" }, buffers: [{ uri: "https://example.com/a.bin" }] }),
    ),
  });
  await page.locator(".creative__alert").waitFor({ timeout: 5000 });
  check(
    /External model references/.test(await page.locator(".creative__alert").innerText()),
    "3D Studio rejects .gltf files with external references",
  );

  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const safeGltf = {
    asset: { version: "2.0" },
    scenes: [{ nodes: [0] }],
    scene: 0,
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [
      {
        byteLength: positions.byteLength,
        uri: `data:application/octet-stream;base64,${Buffer.from(positions.buffer).toString("base64")}`,
      },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
    ],
  };
  await modelInput.setInputFiles({
    name: "safe.gltf",
    mimeType: "model/gltf+json",
    buffer: Buffer.from(JSON.stringify(safeGltf)),
  });
  const importedOk = await page
    .locator(".creative__filename", { hasText: "safe.gltf" })
    .waitFor({ timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  if (!importedOk) {
    const alert = await page.locator(".creative__alert").innerText().catch(() => "none");
    console.error("  import alert:", alert);
  }
  check(importedOk, "3D Studio imports a safe local .gltf model (embedded data only)");
  await page.getByRole("button", { name: "Remove", exact: true }).click();

  // Motion Playground: targets, pause, pointer reactions, capture.
  await openExperience("Motion Playground");
  await page.locator(".creative__gl canvas").waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const playStage = page.locator(".creative__stage");
  const pbox = await playStage.boundingBox();
  if (!pbox) throw new Error("Motion Playground has no bounding box");
  await page.mouse.move(pbox.x + pbox.width * 0.3, pbox.y + pbox.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(pbox.x + pbox.width * 0.7, pbox.y + pbox.height * 0.6, { steps: 10 });
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.getByRole("button", { name: "Torus", exact: true }).click();
  await page.waitForTimeout(600);
  check(
    (await page.getByRole("button", { name: "Torus", exact: true }).getAttribute("aria-pressed")) === "true",
    "Motion Playground switches morph target",
  );
  await page.screenshot({ path: `${OUT_DIR}/10-playground.png` });
  const playDownload = page.waitForEvent("download", { timeout: 5000 });
  await page.getByRole("button", { name: "Capture PNG", exact: true }).click();
  const playFile = await playDownload;
  check(playFile.suggestedFilename() === "gestumotion-motion-playground.png", "Motion Playground captures a PNG");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  check(
    (await page.getByRole("button", { name: "Resume", exact: true }).count()) === 1,
    "Motion Playground pauses and resumes",
  );
  await page.getByRole("button", { name: "Resume", exact: true }).click();

  // 10 consecutive mounts/unmounts across the three experiences.
  const names = ["3D Manipulation Studio", "Motion Playground", "Air Canvas"];
  for (let i = 0; i < 10; i += 1) {
    await openExperience(names[i % names.length]);
    const selector = names[i % names.length] === "Air Canvas" ? ".creative__canvas" : ".creative__gl canvas";
    await page.locator(selector).waitFor({ timeout: 15000 });
    await page.waitForTimeout(120);
  }
  await nav.getByRole("button", { name: "Experiences", exact: true }).click();
  await page.locator(".view.gallery").waitFor({ timeout: 5000 });
  await page.waitForTimeout(400);
  const leftoverCanvases = await page.locator(".view.creative canvas").count();
  const gpu2 = await page.evaluate(() => window.__gmGpu);
  check(leftoverCanvases === 0, "Experience switch unmounts all creative canvases");
  check(gpu2.deleted > 0, `WebGL resources were released on unmount (deletes: ${gpu2.deleted})`);

  check(errors.length === 0, `No console/page errors in Phase 4 flow${errors.length ? ` (${errors.length})` : ""}`);
  check(external.length === 0, "Zero external network requests (Phase 4 flow)");
  await browser.close();
}

async function flowPhase5() {
  console.log("\n[4] Gesture Studio + local persistence (IndexedDB, export/import, delete all)");
  const browser = await launch([]);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const { errors, external } = watchPage(page, "phase5");
  const nav = page.locator(".topbar__nav");
  const openStudio = async () => {
    await nav.getByRole("button", { name: "Experiences", exact: true }).click();
    await page.getByRole("button", { name: "Open Gesture Studio" }).click();
    await page.locator(".gesture-studio").waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
  };

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Experiences", exact: true }).first().click();
  const galleryText = await page.locator(".view.gallery").innerText();
  check(/Gesture Studio/.test(galleryText), "Experience Gallery lists Gesture Studio");
  await page.getByRole("button", { name: "Open Gesture Studio" }).click();
  await page.locator(".gesture-studio").waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT_DIR}/11-gesture-studio.png` });

  // Save a custom rule.
  await page.getByLabel("Rule name").fill("Slow Pinch");
  await page.getByLabel("Base hand gesture").selectOption("pinch");
  await page.getByLabel("Enter threshold").fill("0.7");
  await page.getByLabel("Exit threshold").fill("0.4");
  await page.getByLabel("Cooldown").fill("250");
  await page.getByRole("button", { name: "Save Rule", exact: true }).click();
  await page.locator(".studio-list[aria-label=\"Saved gesture rules\"]", { hasText: "Slow Pinch" }).waitFor({ timeout: 4000 });
  check(true, "Gesture Studio saves a custom rule");

  // Mapping table: save one, block a conflict.
  await page.getByLabel("Mapping gesture").selectOption("pinch");
  await page.getByLabel("Mapping action").selectOption("canvas.clear");
  await page.getByLabel("Mapping scope").selectOption("air-canvas");
  await page.getByRole("button", { name: "Add Mapping", exact: true }).click();
  await page.locator("table.dev-table", { hasText: "Air Canvas · clear canvas" }).waitFor({ timeout: 4000 });
  check(true, "Gesture Studio saves a gesture-to-action mapping");
  await page.getByLabel("Mapping gesture").selectOption("open_palm");
  await page.getByRole("button", { name: "Add Mapping", exact: true }).click();
  const conflictAlert = page.locator(".studio-alert", { hasText: /Conflict/ });
  await conflictAlert.waitFor({ timeout: 4000 });
  const mappingRows = await page.locator("table.dev-table tbody tr").count();
  check(mappingRows === 1, "Gesture Studio blocks a conflicting mapping");

  // Record a landmark-only sample from a synthetic fixture (no camera).
  await nav.getByRole("button", { name: "Developer", exact: true }).click();
  await page.locator('select[aria-label="Synthetic fixture"]').selectOption("jittery_pinch_noise");
  await page.getByRole("button", { name: "play", exact: true }).click();
  await nav.getByRole("button", { name: "Experiences", exact: true }).click();
  await page.getByRole("button", { name: "Open Gesture Studio" }).click();
  await page.locator(".gesture-studio").waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Record 5 s sample", exact: true }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Stop & save sample", exact: true }).click();
  const recordingList = page.locator('.studio-list[aria-label="Landmark recordings"] li');
  await recordingList.first().waitFor({ timeout: 5000 });
  const recordingText = await recordingList.first().innerText();
  check(/frames/.test(recordingText), `Gesture Studio records landmark-only samples (${recordingText.replace(/\s+/g, " ")})`);
  check((await page.getByRole("button", { name: /Run 5 s idle check/ }).count()) === 1, "Gesture Studio shows the idle false-positive checker");
  await page.screenshot({ path: `${OUT_DIR}/11b-gesture-studio-saved.png` });

  // Reload: IndexedDB must keep rules, mappings, and recordings.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Experiences", exact: true }).first().click();
  await page.getByRole("button", { name: "Open Gesture Studio" }).click();
  await page.locator(".gesture-studio").waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  const afterReload = await page.locator(".gesture-studio").innerText();
  check(
    /Slow Pinch/.test(afterReload) && /Air Canvas · clear canvas/.test(afterReload) && /frames/.test(afterReload),
    "Gesture Studio persists rules, mappings, and recordings in IndexedDB after reload",
  );

  // Settings: storage usage, export, import validation, delete all.
  await nav.getByRole("button", { name: "Settings", exact: true }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "View Storage Usage", exact: true }).click();
  await page.locator(".settings__control--stack", { hasText: /1 rule\(s\)/ }).waitFor({ timeout: 4000 });
  const statsText = (
    await page.locator(".settings__control--stack", { hasText: /1 rule\(s\)/ }).innerText()
  ).replace(/\s+/g, " ");
  check(/IndexedDB/.test(statsText), `Settings shows storage usage (${statsText})`);
  const exportDownload = page.waitForEvent("download", { timeout: 5000 });
  await page.getByRole("button", { name: "Export Configuration", exact: true }).click();
  const exported = await exportDownload;
  check(exported.suggestedFilename() === "gestumotion-config.json", "Settings exports configuration JSON");

  const importInput = page.locator('input[aria-label="Import configuration file"]');
  await importInput.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{broken"),
  });
  await page.getByRole("alert").filter({ hasText: /valid JSON/ }).waitFor({ timeout: 4000 });
  check(true, "Settings rejects an invalid import file before writing");

  const importedBundle = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    preferences: {
      mirror: false,
      previewVisible: true,
      skeletonVisible: true,
      smoothingMinCutoff: 1.2,
      smoothingBeta: 0.03,
      reducedMotion: false,
      selectedDeviceId: "",
      modalities: { face: false, pose: false },
    },
    gestureDefinitions: [
      {
        schemaVersion: 1,
        id: "import-rule-1",
        name: "Imported Rule",
        modality: "hand",
        baseGesture: "open_palm",
        thresholds: { enter: 0.7, exit: 0.4, cooldownMs: 200 },
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    actionMappings: [
      {
        schemaVersion: 1,
        id: "import-map-1",
        scope: "air-canvas",
        modality: "hand",
        gestureId: "open_palm",
        actionId: "canvas.undo",
        enabled: true,
      },
    ],
  };
  await importInput.setInputFiles({
    name: "config.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(importedBundle)),
  });
  await page.getByText("Imported 1 rule(s) and 1 mapping(s).").waitFor({ timeout: 5000 });
  check(true, "Settings imports a valid configuration JSON");
  await page.screenshot({ path: `${OUT_DIR}/12-settings-local-data.png` });

  await page.getByRole("button", { name: "Delete All Local Data", exact: true }).click();
  await page.getByRole("button", { name: "Confirm delete all", exact: true }).click();
  await page.getByText("All local data deleted from this browser.").waitFor({ timeout: 5000 });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Experiences", exact: true }).first().click();
  await page.getByRole("button", { name: "Open Gesture Studio" }).click();
  await page.locator(".gesture-studio").waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  const afterDelete = await page.locator(".gesture-studio").innerText();
  check(
    /No saved rules yet/.test(afterDelete) &&
      /No recordings yet/.test(afterDelete) &&
      /No mappings yet/.test(afterDelete),
    "Delete All Local Data wipes rules, recordings, and mappings",
  );

  check(errors.length === 0, `No console/page errors in Phase 5 flow${errors.length ? ` (${errors.length})` : ""}`);
  check(external.length === 0, "Zero external network requests (Phase 5 flow)");
  await browser.close();
}

async function flowPhase6() {
  console.log("\n[5] Accessibility Mode (dwell, head navigation, enlarged targets, reduced motion) + adaptive quality");
  const browser = await launch([]);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const { errors, external } = watchPage(page, "phase6");
  const nav = page.locator(".topbar__nav");

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Experiences", exact: true }).first().click();
  const galleryText = await page.locator(".view.gallery").innerText();
  check(/Accessibility Mode/.test(galleryText), "Experience Gallery lists Accessibility Mode");
  await page.getByRole("button", { name: "Open Accessibility Mode" }).click();
  await page.locator(".view.a11y-mode").waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);

  const navHeightOff = await nav
    .getByRole("button", { name: "Workspace", exact: true })
    .evaluate((el) => el.getBoundingClientRect().height);
  const toggles = page.locator(".view.a11y-mode input[type=checkbox]");
  await toggles.nth(0).click();
  await page.waitForFunction(
    () => document.documentElement.dataset.accessibilityMode === "true",
    null,
    { timeout: 3000 },
  );
  await page.waitForTimeout(150);
  const navHeightOn = await nav
    .getByRole("button", { name: "Workspace", exact: true })
    .evaluate((el) => el.getBoundingClientRect().height);
  check(navHeightOn >= 44 && navHeightOn > navHeightOff, `Accessibility Mode enlarges targets (nav ${navHeightOff}px → ${navHeightOn}px)`);
  await page.screenshot({ path: `${OUT_DIR}/13-accessibility-mode.png` });

  // Dwell delay: set to the minimum of 200 ms.
  const dwellSlider = page.getByLabel("Dwell delay");
  await dwellSlider.focus();
  await page.keyboard.press("Home");
  check((await dwellSlider.inputValue()) === "200", "Dwell delay accepts the 200 ms minimum");

  // Pointer dwell: hold on Target A for 200 ms. Ring progress must appear first.
  const targetA = page.getByRole("button", { name: /Target A/ });
  const boxA = await targetA.boundingBox();
  if (!boxA) throw new Error("Target A has no bounding box");
  await page.mouse.move(boxA.x + boxA.width / 2, boxA.y + boxA.height / 2);
  const ringProgressed = await page
    .waitForFunction(
      () => {
        const ring = document.querySelector(".a11y-ring");
        return (
          ring &&
          ring.getAttribute("data-visible") === "true" &&
          Number(ring.getAttribute("data-progress")) > 0 &&
          Number(ring.getAttribute("data-progress")) <= 1
        );
      },
      null,
      { timeout: 1500 },
    )
    .then(() => true)
    .catch(() => false);
  check(ringProgressed, "Dwell ring shows linear progress while holding a target");
  await page.getByText("Last activated: Target A").waitFor({ timeout: 3000 });
  check(true, "Pointer dwell activates a target after the dwell time");

  // Keyboard parity: Enter activates a focused target.
  const targetC = page.getByRole("button", { name: /Target C/ });
  await targetC.focus();
  await page.keyboard.press("Enter");
  await page.getByText("Last activated: Target C").waitFor({ timeout: 3000 });
  const focusRing = await targetC.evaluate((el) => {
    const style = getComputedStyle(el);
    return { visible: el.matches(":focus-visible"), width: style.outlineWidth };
  });
  check(
    focusRing.width === "3px",
    `Accessibility Mode uses a stronger focus ring (outline ${focusRing.width})`,
  );
  check(true, "Keyboard Enter activates a target in Accessibility Mode");

  // Head navigation: raise dwell to 2000 ms so the cursor does not auto-select, then
  // enable it and play the head fixture through the real engine.
  await dwellSlider.focus();
  await page.keyboard.press("End");
  check((await dwellSlider.inputValue()) === "2000", "Dwell delay accepts the 2000 ms maximum");
  await toggles.nth(1).click();
  check(await toggles.nth(1).isChecked(), "Head navigation can be enabled in Accessibility Mode");

  await nav.getByRole("button", { name: "Developer", exact: true }).click();
  await page.locator('select[aria-label="Synthetic fixture"]').selectOption("head_tilt_deadzone");
  await page.getByRole("button", { name: "play", exact: true }).click();
  await nav.getByRole("button", { name: "Experiences", exact: true }).click();
  await page.getByRole("button", { name: "Open Accessibility Mode" }).click();
  await page.locator(".view.a11y-mode").waitFor({ timeout: 10000 });
  const cursorShown = await page
    .waitForFunction(
      () => {
        const cursor = document.querySelector(".a11y-cursor");
        return cursor && cursor.getAttribute("data-visible") === "true";
      },
      null,
      { timeout: 9000 },
    )
    .then(() => true)
    .catch(() => false);
  check(cursorShown, "Head navigation shows a cursor from calibrated head data");
  const cursorSource = await page
    .locator(".a11y-cursor")
    .getAttribute("data-source")
    .catch(() => null);
  if (cursorShown) check(cursorSource === "head", `Head cursor uses head data (source: ${cursorSource})`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT_DIR}/13b-accessibility-head.png` });

  // Reduced motion toggle.
  await toggles.nth(2).click();
  await page.waitForFunction(
    () => document.documentElement.dataset.reducedMotion === "true",
    null,
    { timeout: 3000 },
  );
  const reducedDuration = await page.evaluate(
    () => getComputedStyle(document.documentElement).getPropertyValue("--gm-dur-base").trim(),
  );
  check(
    reducedDuration.endsWith("ms") && parseFloat(reducedDuration) <= 0.02,
    `Reduced motion collapses transitions (${reducedDuration})`,
  );

  // Adaptive quality readout in Settings and telemetry.
  await nav.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".view.settings").waitFor({ timeout: 5000 });
  const settingsText = await page.locator(".view.settings").innerText();
  check(/Adaptive quality/i.test(settingsText), "Settings shows the adaptive quality readout");
  const telemetryText = await page.locator(".telemetry").innerText();
  check(/QLT/.test(telemetryText) && /(High|Standard|Reduced|Minimal)/.test(telemetryText), "Telemetry bar shows the current quality level");

  check(errors.length === 0, `No console/page errors in Phase 6 flow${errors.length ? ` (${errors.length})` : ""}`);
  check(external.length === 0, "Zero external network requests (Phase 6 flow)");
  await browser.close();
}

try {
  await flowCameraDenied();
  await flowFakeCamera();
  await flowPhase4();
  await flowPhase5();
  await flowPhase6();
} catch (error) {
  console.error("Smoke test crashed:", error);
  failures.push(String(error));
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");

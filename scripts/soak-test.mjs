/**
 * Synthetic memory soak test (Phase 6): runs a fake-camera tracking session while
 * cycling through lazy-loaded experiences, samples the JS heap with CDP, and
 * reports growth. Default duration is 10 minutes.
 *
 * Usage: SOAK_MS=600000 node scripts/soak-test.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const BASE_URL = process.argv[2] ?? "http://localhost:4173";
const DURATION_MS = Number(process.env.SOAK_MS ?? 10 * 60 * 1000);
const INTERVAL_MS = Number(process.env.SOAK_INTERVAL_MS ?? 30_000);
const WARMUP_MS = Number(process.env.SOAK_WARMUP_MS ?? 45_000);
const MAX_GROWTH_MB = Number(process.env.SOAK_MAX_GROWTH_MB ?? 40);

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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: [
    "--no-sandbox",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["camera"],
  });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  const origin = new URL(BASE_URL).origin;
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("  pageerror:", error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error" && !/^INFO: Created TensorFlow Lite/.test(message.text())) {
      errors.push(message.text());
      console.error("  console.error:", message.text());
    }
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/i.test(url) && !url.startsWith(origin)) {
      external.push(url);
      console.error("  external request:", url);
    }
  });

  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  const heapMb = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const metric = metrics.find((item) => item.name === "JSHeapUsedSize");
    return metric ? metric.value / 1048576 : Number.NaN;
  };

  const nav = page.locator(".topbar__nav");
  const goWorkspace = async () => {
    await nav.getByRole("button", { name: "Workspace", exact: true }).click();
    await page.locator(".view.workspace").waitFor({ timeout: 5000 });
  };
  const openExperience = async (name, selector) => {
    await nav.getByRole("button", { name: "Experiences", exact: true }).click();
    await page.getByRole("button", { name: `Open ${name}` }).click();
    await page.locator(selector).waitFor({ timeout: 15000 });
  };

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Launch Workspace" }).click();
  await page.getByRole("button", { name: "Enable Camera" }).click();
  const liveTally = page.locator(".tally", { hasText: /CAM LIVE|LOW CONFIDENCE/ });
  const failed = page.getByRole("heading", { name: "Camera unavailable" });
  const outcome = await Promise.race([
    liveTally.waitFor({ timeout: 30000 }).then(() => "live"),
    failed.waitFor({ timeout: 30000 }).then(() => "error"),
  ]).catch(() => "timeout");
  check(outcome === "live", `Fake-camera tracking session is live (outcome: ${outcome})`);

  const cycle = [
    ["Air Canvas", ".creative__canvas"],
    ["3D Manipulation Studio", ".creative__gl canvas"],
    ["Motion Playground", ".creative__gl canvas"],
    ["Gesture Studio", ".gesture-studio"],
  ];

  const samples = [];
  const startedAt = Date.now();
  let iteration = 0;
  let baseline = null;
  let peak = 0;

  while (Date.now() - startedAt < DURATION_MS) {
    const elapsedMs = Date.now() - startedAt;
    const sample = await heapMb();
    samples.push({ elapsedMs, heapMb: sample });
    if (Number.isFinite(sample)) peak = Math.max(peak, sample);
    if (elapsedMs >= WARMUP_MS && baseline === null) baseline = sample;
    console.log(
      `  [${(elapsedMs / 1000).toFixed(0)}s] heap ${sample.toFixed(1)} MB · camera tally ${(await page.locator(".tally").first().innerText().catch(() => "n/a")).replace(/\s+/g, " ")}`,
    );

    // Exercise lazy experiences, then return to the live workspace.
    const [name, selector] = cycle[iteration % cycle.length];
    iteration += 1;
    try {
      await openExperience(name, selector);
      await sleep(1200);
      await goWorkspace();
    } catch (error) {
      console.error(`  cycle error (${name}):`, error instanceof Error ? error.message : String(error));
    }

    const remaining = DURATION_MS - (Date.now() - startedAt);
    if (remaining <= 0) break;
    await sleep(Math.min(INTERVAL_MS, remaining));
  }

  const finalSample = samples[samples.length - 1]?.heapMb ?? Number.NaN;
  const base = baseline ?? samples[Math.floor(samples.length / 3)]?.heapMb ?? Number.NaN;
  const growth = finalSample - base;
  console.log(
    `\n  duration ${(DURATION_MS / 1000).toFixed(0)}s · samples ${samples.length} · baseline ${base.toFixed(1)} MB · peak ${peak.toFixed(1)} MB · final ${finalSample.toFixed(1)} MB · growth ${growth.toFixed(1)} MB`,
  );

  check(
    Number.isFinite(growth) && growth <= MAX_GROWTH_MB,
    `Heap growth after warmup is ${growth.toFixed(1)} MB (limit ${MAX_GROWTH_MB} MB)`,
  );
  const cameraStillLive = await page
    .locator(".tally")
    .first()
    .innerText()
    .then((text) => /CAM LIVE|LOW CONFIDENCE/.test(text))
    .catch(() => false);
  check(cameraStillLive, "Camera tracking stays live after the soak cycles");
  check(errors.length === 0, `No console/page errors during soak${errors.length ? ` (${errors.length})` : ""}`);
  check(external.length === 0, "Zero external network requests during soak");
} catch (error) {
  console.error("Soak test crashed:", error);
  failures.push(String(error));
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} soak check(s) failed.`);
  process.exit(1);
}
console.log("\nSoak test passed.");

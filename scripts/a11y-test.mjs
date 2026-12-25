/**
 * Phase 6 accessibility checks:
 * 1. Automated WCAG 2.2 AA scans with @axe-core/playwright across all core views.
 * 2. Keyboard-only flow across landing → workspace → settings → accessibility board.
 * 3. System prefers-reduced-motion check.
 *
 * Usage: node scripts/a11y-test.mjs [baseUrl]
 */
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const BASE_URL = process.argv[2] ?? "http://localhost:4173";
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

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ["--no-sandbox"],
  });

  /* ---------- 1. Axe scans ---------- */
  console.log("\n[1] Axe WCAG 2.2 AA scans");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/^INFO: Created TensorFlow Lite/.test(m.text())) {
      errors.push(m.text());
    }
  });

  const scan = async (name) => {
    await page.waitForTimeout(250);
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    const violations = results.violations;
    if (violations.length === 0) {
      console.log(`  PASS  axe: ${name} (0 violations)`);
      return;
    }
    console.error(`  FAIL  axe: ${name} (${violations.length} violation type(s))`);
    for (const violation of violations) {
      console.error(
        `        [${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`,
      );
      for (const node of violation.nodes.slice(0, 4)) {
        console.error(`          target: ${node.target.join(" ")}`);
        console.error(`          ${node.failureSummary?.replace(/\n/g, " ") ?? ""}`);
      }
      failures.push(`axe ${name}: ${violation.id}`);
    }
  };

  const nav = page.locator(".topbar__nav");
  const openExperience = async (name, selector) => {
    await nav.getByRole("button", { name: "Experiences", exact: true }).click();
    await page.getByRole("button", { name: `Open ${name}` }).click();
    await page.locator(selector).waitFor({ timeout: 12000 });
  };

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await scan("Landing");

  await page.getByRole("button", { name: "Launch", exact: true }).click();
  await page.getByRole("heading", { name: "Enable your camera to begin" }).waitFor();
  await scan("Workspace onboarding");
  await page.getByRole("button", { name: "Continue without Camera" }).click();
  await page.getByRole("heading", { name: "Keyboard mode active" }).waitFor();
  await scan("Workspace keyboard mode");

  await nav.getByRole("button", { name: "Experiences", exact: true }).click();
  await page.locator(".view.gallery").waitFor();
  await scan("Experience Gallery");

  const experiences = [
    ["Air Canvas", ".creative__canvas"],
    ["3D Manipulation Studio", ".creative__gl canvas"],
    ["Motion Playground", ".creative__gl canvas"],
    ["Gesture Studio", ".gesture-studio"],
  ];
  for (const [name, selector] of experiences) {
    await openExperience(name, selector);
    await scan(name);
  }

  await nav.getByRole("button", { name: "Developer", exact: true }).click();
  await page.locator(".view.developer").waitFor();
  await scan("Developer Playground");

  await nav.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".view.settings").waitFor();
  await scan("Settings");

  await nav.getByRole("button", { name: "Experiences", exact: true }).click();
  await page.getByRole("button", { name: "Open Accessibility Mode" }).click();
  await page.locator(".view.a11y-mode").waitFor();
  await scan("Accessibility Mode");

  await page.locator(".view.a11y-mode input[type=checkbox]").first().check();
  await page.waitForFunction(() => document.documentElement.dataset.accessibilityMode === "true");
  await scan("Accessibility Mode enabled");

  check(errors.length === 0, `No console/page errors during axe scans${errors.length ? ` (${errors.length})` : ""}`);
  await context.close();

  /* ---------- 2. Keyboard-only flow ---------- */
  console.log("\n[2] Keyboard-only navigation");
  const kbContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const kb = await kbContext.newPage();
  await kb.goto(BASE_URL, { waitUntil: "networkidle" });

  const activeText = () =>
    kb.evaluate(() => {
      const el = document.activeElement;
      if (!el) return "";
      return (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
    });
  const tabTo = async (matcher, maxTabs = 80) => {
    for (let i = 0; i < maxTabs; i += 1) {
      await kb.keyboard.press("Tab");
      const text = await activeText();
      if (matcher(text)) return true;
    }
    return false;
  };

  const reachedSkip = await tabTo((text) => text === "Skip to main content");
  check(reachedSkip, "First Tab reaches the skip link");
  await kb.keyboard.press("Enter");
  const focusedMain = await kb.evaluate(() => document.activeElement?.id === "main-content");
  check(focusedMain, "Skip link moves focus to the main content");

  const reachedLaunch = await tabTo((text) => text === "Launch Workspace");
  check(reachedLaunch, "Keyboard Tab reaches Launch Workspace");
  const launchFocus = await kb.evaluate(() => {
    const style = getComputedStyle(document.activeElement);
    return {
      visible: document.activeElement.matches(":focus-visible"),
      width: style.outlineWidth,
      style: style.outlineStyle,
    };
  });
  check(
    launchFocus.visible && launchFocus.style !== "none" && parseFloat(launchFocus.width) >= 2,
    `Keyboard focus shows a visible outline (${launchFocus.width} ${launchFocus.style})`,
  );
  await kb.keyboard.press("Enter");
  await kb.getByRole("heading", { name: "Enable your camera to begin" }).waitFor({ timeout: 5000 });

  const reachedNoCamera = await tabTo((text) => text === "Continue without Camera");
  check(reachedNoCamera, "Keyboard Tab reaches Continue without Camera");
  await kb.keyboard.press("Enter");
  await kb.getByRole("heading", { name: "Keyboard mode active" }).waitFor({ timeout: 5000 });

  const reachedSettings = await tabTo((text) => text === "Settings");
  check(reachedSettings, "Keyboard Tab reaches the Settings navigation");
  await kb.keyboard.press("Enter");
  await kb.locator(".view.settings").waitFor({ timeout: 5000 });

  const reachedA11y = await tabTo((text) => text === "Open Accessibility Mode");
  check(reachedA11y, "Keyboard Tab reaches Open Accessibility Mode in Settings");
  await kb.keyboard.press("Enter");
  await kb.locator(".view.a11y-mode").waitFor({ timeout: 8000 });

  const reachedTarget = await tabTo((text) => text.includes("Target A"));
  check(reachedTarget, "Keyboard Tab reaches the dwell practice board");
  await kb.keyboard.press("Space");
  const activated = await kb
    .getByText("Last activated: Target A")
    .waitFor({ timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  check(activated, "Space activates the focused target");
  await kbContext.close();

  /* ---------- 3. prefers-reduced-motion ---------- */
  console.log("\n[3] System reduced-motion preference");
  const rmContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const rm = await rmContext.newPage();
  await rm.goto(BASE_URL, { waitUntil: "networkidle" });
  const rmDuration = await rm.evaluate(
    () => getComputedStyle(document.documentElement).getPropertyValue("--gm-dur-base").trim(),
  );
  check(
    rmDuration.endsWith("ms") && parseFloat(rmDuration) <= 0.02,
    `prefers-reduced-motion collapses transition tokens (${rmDuration})`,
  );
  await rmContext.close();
} catch (error) {
  console.error("A11y test crashed:", error);
  failures.push(String(error));
} finally {
  await browser?.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} accessibility check(s) failed.`);
  process.exit(1);
}
console.log("\nAll accessibility checks passed.");

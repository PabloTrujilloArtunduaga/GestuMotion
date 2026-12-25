/**
 * Responsive visual QA: captures key views at desktop, tablet, and mobile sizes
 * and checks for horizontal page overflow. No camera is needed.
 *
 * Usage: node scripts/visual-qa.mjs [baseUrl]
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

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
];

const failures = [];
const check = (condition, message) => {
  if (condition) console.log(`  PASS  ${message}`);
  else {
    console.error(`  FAIL  ${message}`);
    failures.push(message);
  }
};

const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: ["--no-sandbox"],
});

try {
  for (const viewport of VIEWPORTS) {
    console.log(`\n[${viewport.name}] ${viewport.width}×${viewport.height}`);
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !/^INFO: Created TensorFlow Lite/.test(message.text())) {
        errors.push(message.text());
      }
    });

    const shot = async (name) => {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT_DIR}/qa-${viewport.name}-${name}.png` });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      check(overflow <= 1, `${viewport.name} ${name}: no horizontal overflow (${overflow}px)`);
    };
    const go = async (view) => {
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      if (view === "landing") return;
      await page.getByRole("button", { name: "Launch", exact: true }).click();
      await page.waitForTimeout(200);
      if (view === "workspace") {
        await page.getByRole("button", { name: "Continue without Camera" }).click();
        await page.getByRole("heading", { name: "Keyboard mode active" }).waitFor();
        return;
      }
      const nav = page.locator(".topbar__nav");
      if (view === "gallery") {
        await nav.getByRole("button", { name: "Experiences", exact: true }).click();
        await page.locator(".view.gallery").waitFor();
      } else if (view === "settings") {
        await nav.getByRole("button", { name: "Settings", exact: true }).click();
        await page.locator(".view.settings").waitFor();
      } else if (view === "accessibility") {
        await nav.getByRole("button", { name: "Experiences", exact: true }).click();
        await page.getByRole("button", { name: "Open Accessibility Mode" }).click();
        await page.locator(".view.a11y-mode").waitFor();
      } else if (view === "gesture-studio") {
        await nav.getByRole("button", { name: "Experiences", exact: true }).click();
        await page.getByRole("button", { name: "Open Gesture Studio" }).click();
        await page.locator(".gesture-studio").waitFor();
      } else if (view === "air-canvas") {
        await nav.getByRole("button", { name: "Experiences", exact: true }).click();
        await page.getByRole("button", { name: "Open Air Canvas" }).click();
        await page.locator(".creative__canvas").waitFor();
      } else if (view === "playground") {
        await nav.getByRole("button", { name: "Experiences", exact: true }).click();
        await page.getByRole("button", { name: "Open Motion Playground" }).click();
        await page.locator(".creative__gl canvas").waitFor();
      }
    };

    await go("landing");
    await shot("landing");
    await go("workspace");
    await shot("workspace-no-camera");
    await go("gallery");
    await shot("gallery");
    await go("accessibility");
    await shot("accessibility");
    await go("settings");
    await shot("settings");
    await go("gesture-studio");
    await shot("gesture-studio");
    await go("air-canvas");
    await shot("air-canvas");
    await go("playground");
    await shot("playground");

    check(errors.length === 0, `${viewport.name}: no console/page errors`);
    await context.close();
  }
} catch (error) {
  console.error("Visual QA crashed:", error);
  failures.push(String(error));
}

await browser.close();
if (failures.length > 0) {
  console.error(`\n${failures.length} visual QA check(s) failed.`);
  process.exit(1);
}
console.log("\nAll responsive visual QA checks passed.");

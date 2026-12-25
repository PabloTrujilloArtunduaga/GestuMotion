/**
 * Phase 7 post-build step:
 * 1. Checks that the production build has no JavaScript source maps.
 * 2. Writes dist/sw-manifest.json with every file the optional Service Worker
 *    should cache for offline launch (shell, JS/CSS/fonts, self-hosted WASM
 *    and model weights). Paths are relative to the deployed base URL.
 *
 * Usage: node scripts/postbuild.mjs
 */
import { readdir, stat, writeFile, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const DIST = "dist";
const EXCLUDE = new Set(["sw.js", "sw-manifest.json", "_headers"]);

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

const files = await walk(DIST);
const maps = files.filter((file) => file.endsWith(".map"));
if (maps.length > 0) {
  console.error(`Found ${maps.length} source map file(s) in dist. Remove them before release.`);
  process.exit(1);
}

for (const required of ["index.html", "sw.js"]) {
  if (!files.some((file) => relative(DIST, file).split(sep).join("/") === required)) {
    console.error(`Missing expected build output: ${required}`);
    process.exit(1);
  }
}
if (!files.some((file) => relative(DIST, file).split(sep).join("/").startsWith("assets/"))) {
  console.error("Missing expected build output: assets/");
  process.exit(1);
}

const manifest = files
  .map((file) => relative(DIST, file).split(sep).join("/"))
  .filter((path) => !EXCLUDE.has(path))
  .sort();

await writeFile(join(DIST, "sw-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

const html = await readFile(join(DIST, "index.html"), "utf8");
if (!html.includes("Content-Security-Policy")) {
  console.error("Built index.html is missing the Content-Security-Policy meta tag.");
  process.exit(1);
}

let totalBytes = 0;
for (const file of files) totalBytes += (await stat(file)).size;
console.log(
  `Postbuild OK: ${manifest.length} files in sw-manifest.json, ${(totalBytes / 1048576).toFixed(1)} MB total, no source maps, CSP meta present.`,
);

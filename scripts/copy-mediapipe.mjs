#!/usr/bin/env node
/**
 * Self-hosts the MediaPipe Tasks Vision runtime and model weights.
 * Zero external runtime requests are made by the application after this step.
 *
 * Usage:
 *   node scripts/copy-mediapipe.mjs            # copy WASM + download the hand model
 *   node scripts/copy-mediapipe.mjs --all      # also download face + pose models
 */
import { copyFile, mkdir, readdir, stat, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = join(root, "node_modules", "@mediapipe", "tasks-vision");
const wasmSrc = join(pkgDir, "wasm");
const wasmDest = join(root, "public", "wasm");
const modelsDest = join(root, "public", "models");

const MODELS = {
  hand: {
    file: "hand_landmarker.task",
    url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    optional: false,
  },
  face: {
    file: "face_landmarker.task",
    url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    optional: true,
  },
  pose: {
    file: "pose_landmarker_lite.task",
    url: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    optional: true,
  },
};

const downloadAll = process.argv.includes("--all");

async function copyWasm() {
  if (!existsSync(wasmSrc)) {
    throw new Error(`MediaPipe WASM folder not found: ${wasmSrc}. Run npm install first.`);
  }
  await mkdir(wasmDest, { recursive: true });
  const files = await readdir(wasmSrc);
  let copied = 0;
  for (const file of files) {
    // Only the Vision tasks runtime is needed; mask_tracker WASM is unused and heavy.
    if (!/^vision_wasm.*\.(wasm|js)$/.test(file)) continue;
    await copyFile(join(wasmSrc, file), join(wasmDest, file));
    copied += 1;
  }
  console.log(`[assets] copied ${copied} WASM runtime files -> public/wasm/`);
}

async function fetchModel(name, { file, url, optional }) {
  const dest = join(modelsDest, file);
  if (existsSync(dest) && (await stat(dest)).size > 0) {
    console.log(`[assets] ${file} already present`);
    return;
  }
  try {
    console.log(`[assets] downloading ${file} ...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await mkdir(modelsDest, { recursive: true });
    await writeFile(dest, buf);
    console.log(`[assets] ${file} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
  } catch (err) {
    if (optional) {
      console.warn(`[assets] skipped optional model ${name}: ${err.message}`);
      return;
    }
    throw err;
  }
}

async function writeThirdPartyNotices() {
  const licensePath = join(pkgDir, "LICENSE");
  const license = existsSync(licensePath) ? await readFile(licensePath, "utf8") : "";
  const notice = `# Third-Party Notices

## MediaPipe Tasks Vision

- Package: \`@mediapipe/tasks-vision\`
- License: Apache License 2.0
- Source: https://github.com/google-ai-edge/mediapipe
- Bundled artifacts: self-hosted WASM runtime under \`public/wasm/\` and model
  weights under \`public/models/\` (hand_landmarker, optional face_landmarker and
  pose_landmarker_lite).

${license}`;
  await writeFile(join(root, "THIRD_PARTY_NOTICES.md"), notice);
}

await copyWasm();
await fetchModel("hand", MODELS.hand);
if (downloadAll) {
  await fetchModel("face", MODELS.face);
  await fetchModel("pose", MODELS.pose);
}
await writeThirdPartyNotices();
console.log("[assets] done");

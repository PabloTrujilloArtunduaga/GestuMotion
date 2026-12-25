#!/usr/bin/env node
/**
 * Generates deterministic synthetic hand-landmark fixtures for the Gesture Engine.
 * No camera or network is needed. Output: src/gesture/__fixtures__/*.json
 *
 * World landmarks are normalized (wrist at origin, wrist→middle MCP = 1).
 * Image landmarks are normalized image coordinates, unmirrored (raw camera space).
 * Motion fixture trajectories are authored in mirrored preview space and converted
 * to raw image space (rawX = 1 - previewX), matching the default mirror preview.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "src", "gesture", "__fixtures__");
await mkdir(outDir, { recursive: true });

const FPS = 30;
const FRAME_MS = 1000 / FPS;
const DEG = Math.PI / 180;
const IMAGE_SCALE = 0.16;
const DEFAULT_WRIST_IMAGE = { x: 0.5, y: 0.62 };

const FINGERS = {
  index: { mcp: [-0.52, -1.05, 0], lengths: [0.42, 0.28, 0.23], splay: -0.07 },
  middle: { mcp: [-0.08, -1.1, 0], lengths: [0.45, 0.3, 0.24], splay: 0.0 },
  ring: { mcp: [0.38, -1.05, 0], lengths: [0.42, 0.28, 0.23], splay: 0.07 },
  pinky: { mcp: [0.78, -0.9, 0], lengths: [0.34, 0.22, 0.2], splay: 0.14 },
};
const FINGER_BENDS = [50, 70, 55];
const FINGER_ORDER = ["index", "middle", "ring", "pinky"];

const THUMB_START = [-0.5, -0.35, 0.05];
const THUMB_LENGTHS = [0.36, 0.31, 0.27];
const THUMB_EXT_DIRS = [
  [-0.62, -0.72, 0.3],
  [-0.55, -0.8, 0.22],
  [-0.45, -0.86, 0.2],
];
const THUMB_CURL_DIRS = [
  [-0.3, -0.6, 0.74],
  [0.7, 0.2, 0.68],
  [0.5, 0.75, 0.43],
];

function norm(v) {
  const m = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / m, v[1] / m, v[2] / m];
}
function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function fingerPoints(mcp, lengths, splay, curl) {
  const points = [mcp];
  let p = mcp;
  let angle = 0;
  for (let i = 0; i < 3; i += 1) {
    angle += curl * FINGER_BENDS[i] * DEG;
    const dir = norm([splay, -Math.cos(angle), -Math.sin(angle)]);
    p = add(p, scale(dir, lengths[i]));
    points.push(p);
  }
  return points; // [MCP, PIP, DIP, TIP]
}

function thumbPoints(curl) {
  const points = [THUMB_START];
  let p = THUMB_START;
  for (let i = 0; i < 3; i += 1) {
    const mixed = THUMB_EXT_DIRS[i].map(
      (value, j) => value * (1 - curl) + THUMB_CURL_DIRS[i][j] * curl,
    );
    const dir = norm(mixed);
    p = add(p, scale(dir, THUMB_LENGTHS[i]));
    points.push(p);
  }
  return points; // [CMC, MCP, IP, TIP]
}

const POSE_SPECS = {
  open_palm: { thumb: 0, fingers: { index: 0, middle: 0, ring: 0, pinky: 0 } },
  closed_fist: { thumb: 1, fingers: { index: 1, middle: 1, ring: 1, pinky: 1 } },
  index_point: { thumb: 1, fingers: { index: 0, middle: 1, ring: 1, pinky: 1 } },
  pinch: { thumb: 0.4, fingers: { index: 0.62, middle: 0.85, ring: 1, pinky: 1 }, pinchThumb: true },
  peace: { thumb: 1, fingers: { index: 0, middle: 0, ring: 1, pinky: 1 } },
  thumb_up: { thumb: 0, fingers: { index: 1, middle: 1, ring: 1, pinky: 1 } },
  thumb_down: { rotate180: true, thumb: 0, fingers: { index: 1, middle: 1, ring: 1, pinky: 1 } },
  // Neutral release pose: fingers curled, thumb held sideways (no pose should exceed exit).
  neutral: { neutralThumb: true, thumb: 0, fingers: { index: 1, middle: 1, ring: 1, pinky: 1 } },
};

/** Builds 21 world landmarks: [0]=wrist, [1..4]=thumb, [5..8] index, [9..12] middle, [13..16] ring, [17..20] pinky. */
function buildWorld(poseName) {
  const spec = POSE_SPECS[poseName];
  if (!spec) throw new Error(`Unknown pose ${poseName}`);

  const points = new Array(21);
  points[0] = [0, 0, 0];
  const thumb = thumbPoints(spec.thumb);
  for (let i = 0; i < 4; i += 1) points[1 + i] = thumb[i];

  FINGER_ORDER.forEach((fingerName, fingerIndex) => {
    const finger = FINGERS[fingerName];
    const joints = fingerPoints(finger.mcp, finger.lengths, finger.splay, spec.fingers[fingerName]);
    for (let i = 0; i < 4; i += 1) points[5 + fingerIndex * 4 + i] = joints[i];
  });

  if (spec.neutralThumb) {
    const horizontal = [
      [-0.5, -0.35, 0.05],
      [-0.85, -0.42, 0.06],
      [-1.15, -0.47, 0.08],
      [-1.4, -0.5, 0.1],
    ];
    for (let i = 0; i < 4; i += 1) points[1 + i] = horizontal[i];
  }

  if (spec.pinchThumb) {
    const indexTip = points[8];
    const target = [indexTip[0] + 0.18, indexTip[1] + 0.05, indexTip[2] + 0.1];
    const cmc = points[1];
    const v = [target[0] - cmc[0], target[1] - cmc[1], target[2] - cmc[2]];
    points[2] = [cmc[0] + v[0] * 0.36 - 0.05, cmc[1] + v[1] * 0.36, cmc[2] + v[2] * 0.36 + 0.03];
    points[3] = [cmc[0] + v[0] * 0.67 - 0.02, cmc[1] + v[1] * 0.67, cmc[2] + v[2] * 0.67 + 0.02];
    points[4] = target;
  }

  if (spec.rotate180) {
    for (let i = 0; i < points.length; i += 1) {
      points[i] = [-points[i][0], -points[i][1], points[i][2]];
    }
  }
  return points;
}

function round(value, digits = 4) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function buildHandFrame(poseName, handedness, wristImage, noise = null) {
  const world = buildWorld(poseName);
  const landmarks = world.map(([wx, wy, wz], index) => {
    let x = wristImage.x + IMAGE_SCALE * wx;
    let y = wristImage.y + IMAGE_SCALE * wy;
    const z = IMAGE_SCALE * wz;
    if (noise) {
      x += noise.image[index][0];
      y += noise.image[index][1];
    }
    return [round(x), round(y), round(z)];
  });
  const noisyWorld = world.map(([wx, wy, wz], index) => {
    if (!noise) return [round(wx, 4), round(wy, 4), round(wz, 4)];
    return [
      round(wx + noise.world[index][0], 4),
      round(wy + noise.world[index][1], 4),
      round(wz + noise.world[index][2], 4),
    ];
  });
  return { handedness, score: 0.98, landmarks, world: noisyWorld };
}

function rawWrist(previewX, previewY, mirrored = true) {
  return { x: mirrored ? 1 - previewX : previewX, y: previewY };
}

function frame(t, hands) {
  return { t: Math.round(t), hands };
}

function handAt(poseName, handedness, previewX, previewY, noise = null) {
  return buildHandFrame(poseName, handedness, rawWrist(previewX, previewY), noise);
}

/* ---------- Deterministic noise ---------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise(rand, amplitude) {
  const image = Array.from({ length: 21 }, () => [(rand() * 2 - 1) * 0.004, (rand() * 2 - 1) * 0.004]);
  const world = Array.from({ length: 21 }, () => [
    (rand() * 2 - 1) * amplitude,
    (rand() * 2 - 1) * amplitude,
    (rand() * 2 - 1) * amplitude,
  ]);
  return { image, world };
}

/* ---------- Fixture builders ---------- */

const fixtures = [];

function addFixture(name, description, frames, options = {}) {
  fixtures.push({ name, description, fps: FPS, mirrored: true, ...options, frames });
}

// 1. Open palm held steady, then released to a neutral hand.
{
  const frames = [];
  for (let i = 0; i < 18; i += 1) {
    frames.push(frame(i * FRAME_MS, [handAt("open_palm", "Right", 0.5, 0.62)]));
  }
  for (let i = 0; i < 9; i += 1) {
    frames.push(frame((18 + i) * FRAME_MS, [handAt("neutral", "Right", 0.5, 0.62)]));
  }
  addFixture("open_palm_steady", "Open palm held for 600 ms, then a neutral hand.", frames);
}

// 2. Pinch hold then release.
{
  const frames = [];
  for (let i = 0; i < 18; i += 1) {
    frames.push(frame(i * FRAME_MS, [handAt("pinch", "Right", 0.5, 0.62)]));
  }
  for (let i = 0; i < 12; i += 1) {
    frames.push(frame((18 + i) * FRAME_MS, [handAt("neutral", "Right", 0.5, 0.62)]));
  }
  addFixture("pinch_hold_release", "Pinch held for 600 ms, then released to a neutral hand.", frames);
}

// 3. Fist → open palm transition.
{
  const frames = [];
  for (let i = 0; i < 10; i += 1) {
    frames.push(frame(i * FRAME_MS, [handAt("closed_fist", "Right", 0.5, 0.62)]));
  }
  for (let i = 0; i < 14; i += 1) {
    frames.push(frame((10 + i) * FRAME_MS, [handAt("open_palm", "Right", 0.5, 0.62)]));
  }
  for (let i = 0; i < 10; i += 1) {
    frames.push(frame((24 + i) * FRAME_MS, [handAt("neutral", "Right", 0.5, 0.62)]));
  }
  addFixture("fist_to_palm_transition", "Closed fist, then open palm, then a neutral hand.", frames);
}

// 4. Jittery pinch hold (validates smoothing + zero flicker).
{
  const rand = mulberry32(42);
  const frames = [];
  for (let i = 0; i < 61; i += 1) {
    const noise = makeNoise(rand, 0.012);
    frames.push(frame(i * FRAME_MS, [handAt("pinch", "Right", 0.5, 0.62, noise)]));
  }
  for (let i = 0; i < 12; i += 1) {
    frames.push(frame((61 + i) * FRAME_MS, [handAt("neutral", "Right", 0.5, 0.62)]));
  }
  addFixture(
    "jittery_pinch_noise",
    "Pinch held for ~2 s with deterministic landmark jitter, then released.",
    frames,
  );
}

// 5-8. Directional swipes (trajectory in mirrored preview space).
function makeSwipe(name, description, from, to) {
  const frames = [];
  const stillBefore = 4;
  const moveFrames = 10;
  const stillAfter = 16;
  for (let i = 0; i < stillBefore; i += 1) {
    frames.push(frame(i * FRAME_MS, [handAt("open_palm", "Right", from[0], from[1])]));
  }
  for (let i = 0; i <= moveFrames; i += 1) {
    const u = i / moveFrames;
    const x = from[0] + (to[0] - from[0]) * u;
    const y = from[1] + (to[1] - from[1]) * u;
    frames.push(frame((stillBefore + i) * FRAME_MS, [handAt("open_palm", "Right", x, y)]));
  }
  const endFrame = stillBefore + moveFrames;
  for (let i = 1; i <= stillAfter; i += 1) {
    frames.push(frame((endFrame + i) * FRAME_MS, [handAt("open_palm", "Right", to[0], to[1])]));
  }
  addFixture(name, description, frames);
}
makeSwipe("swipe_left_fast", "Open hand swipes left across the preview (mirrored x).", [0.66, 0.45], [0.32, 0.45]);
makeSwipe("swipe_right_fast", "Open hand swipes right across the preview.", [0.34, 0.45], [0.68, 0.45]);
makeSwipe("swipe_up_fast", "Open hand swipes upward.", [0.5, 0.68], [0.5, 0.34]);
makeSwipe("swipe_down_fast", "Open hand swipes downward.", [0.5, 0.34], [0.5, 0.68]);

// 9-10. Circles (clockwise / counter-clockwise in preview space).
function makeCircle(name, description, direction) {
  const frames = [];
  const cx = 0.5;
  const cy = 0.48;
  const radius = 0.12;
  const circleFrames = 24;
  for (let i = 0; i <= circleFrames; i += 1) {
    const angle = direction * (i / circleFrames) * Math.PI * 2;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    frames.push(frame(i * FRAME_MS, [handAt("open_palm", "Right", x, y)]));
  }
  const endFrame = circleFrames;
  for (let i = 1; i <= 55; i += 1) {
    frames.push(frame((endFrame + i) * FRAME_MS, [handAt("open_palm", "Right", cx + radius, cy)]));
  }
  addFixture(name, description, frames);
}
makeCircle("circle_cw", "Open hand traces one clockwise circle, then holds still.", 1);
makeCircle("circle_ccw", "Open hand traces one counter-clockwise circle, then holds still.", -1);

// 11-12. Two-hand spread / pinch.
function makeTwoHand(name, description, startHalf, endHalf) {
  const frames = [];
  const cy = 0.56;
  const holdBefore = 5;
  const moveFrames = 12;
  const holdAfter = 20;
  for (let i = 0; i < holdBefore; i += 1) {
    frames.push(
      frame(i * FRAME_MS, [
        handAt("open_palm", "Left", 0.5 - startHalf, cy),
        handAt("open_palm", "Right", 0.5 + startHalf, cy),
      ]),
    );
  }
  for (let i = 0; i <= moveFrames; i += 1) {
    const u = i / moveFrames;
    const half = startHalf + (endHalf - startHalf) * u;
    frames.push(
      frame((holdBefore + i) * FRAME_MS, [
        handAt("open_palm", "Left", 0.5 - half, cy),
        handAt("open_palm", "Right", 0.5 + half, cy),
      ]),
    );
  }
  const endFrame = holdBefore + moveFrames;
  for (let i = 1; i <= holdAfter; i += 1) {
    frames.push(
      frame((endFrame + i) * FRAME_MS, [
        handAt("open_palm", "Left", 0.5 - endHalf, cy),
        handAt("open_palm", "Right", 0.5 + endHalf, cy),
      ]),
    );
  }
  addFixture(name, description, frames);
}
makeTwoHand("two_hand_spread", "Two open hands move apart, then hold still.", 0.08, 0.23);
makeTwoHand("two_hand_pinch", "Two open hands move together, then hold still.", 0.23, 0.08);

// 13. Tracking loss mid-grab.
{
  const frames = [];
  for (let i = 0; i < 16; i += 1) {
    frames.push(frame(i * FRAME_MS, [handAt("pinch", "Right", 0.5, 0.62)]));
  }
  for (let i = 0; i < 10; i += 1) {
    frames.push(frame((16 + i) * FRAME_MS, []));
  }
  for (let i = 0; i < 6; i += 1) {
    frames.push(frame((26 + i) * FRAME_MS, [handAt("neutral", "Right", 0.5, 0.62)]));
  }
  addFixture(
    "tracking_loss_mid_grab",
    "Pinch becomes active, the hand leaves the frame (tracking loss), then the neutral hand returns.",
    frames,
  );
}

/* ---------- Face fixtures (head pose matrix, blink, mouth) ---------- */

/** Builds a 4x4 column-major rotation matrix, R = Ry(yaw) * Rx(pitch) * Rz(roll). */
function rotationMatrix(yawRaw, pitchRaw, rollRaw) {
  const y = yawRaw * DEG;
  const p = pitchRaw * DEG;
  const r = rollRaw * DEG;
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  const rows = [
    [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp],
    [cp * sr, cp * cr, -sp],
    [-sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp],
  ];
  const data = new Array(16).fill(0);
  for (let col = 0; col < 3; col += 1) {
    for (let row = 0; row < 3; row += 1) data[col * 4 + row] = round(rows[row][col], 5);
  }
  data[15] = 1;
  return data;
}

/**
 * Face fixture authored in mirrored preview space (mirrored: true):
 * raw yaw and roll are negated so the engine reports the authored angles.
 */
function faceAt({ yaw = 0, pitch = 0, roll = 0, blink = 0, jaw = 0 } = {}) {
  return {
    matrix: rotationMatrix(-yaw, pitch, -roll),
    blendshapes: { eyeBlinkLeft: blink, eyeBlinkRight: blink, jawOpen: jaw },
    landmarks: { 1: [0.5, 0.42, 0] },
    score: 0.99,
  };
}

function faceFrame(t, face) {
  return { t: Math.round(t), hands: [], face };
}

// 14. Head calibration, dead-zone jitter, then a tilt to the right.
{
  const frames = [];
  const calibrationMs = 1500;
  // Neutral pose for calibration.
  for (let i = 0; i * FRAME_MS <= calibrationMs; i += 1) {
    frames.push(faceFrame(i * FRAME_MS, faceAt()));
  }
  // Jitter inside the dead zone: yaw ±7, pitch ±7, roll ±6.
  const deadStart = calibrationMs;
  for (let i = 1; i <= 30; i += 1) {
    const sign = i % 2 === 0 ? 1 : -1;
    frames.push(
      faceFrame(deadStart + i * FRAME_MS, faceAt({ yaw: 7 * sign, pitch: 7 * sign, roll: 6 * sign })),
    );
  }
  // Tilt right past the dead zone, hold, then return to neutral.
  const tiltStart = deadStart + 30 * FRAME_MS;
  for (let i = 0; i < 24; i += 1) {
    frames.push(faceFrame(tiltStart + i * FRAME_MS, faceAt({ roll: 18 })));
  }
  const neutralStart = tiltStart + 24 * FRAME_MS;
  for (let i = 1; i <= 40; i += 1) {
    frames.push(faceFrame(neutralStart + i * FRAME_MS, faceAt()));
  }
  fixtures.push({
    name: "head_tilt_deadzone",
    description:
      "Neutral head calibration (1.5 s), jitter inside the dead zone, then a right head tilt and return.",
    fps: FPS,
    mirrored: true,
    calibrationMs,
    frames,
  });
}

// 15. Blink and mouth open after neutral calibration.
{
  const frames = [];
  const calibrationMs = 1500;
  for (let i = 0; i * FRAME_MS <= calibrationMs; i += 1) frames.push(faceFrame(i * FRAME_MS, faceAt()));
  let t = calibrationMs;
  const push = (ms, face) => {
    t += ms;
    frames.push(faceFrame(t, face));
  };
  for (let i = 0; i < 8; i += 1) push(FRAME_MS, faceAt());
  for (let i = 0; i < 9; i += 1) push(FRAME_MS, faceAt({ blink: 0.9 }));
  for (let i = 0; i < 10; i += 1) push(FRAME_MS, faceAt());
  for (let i = 0; i < 14; i += 1) push(FRAME_MS, faceAt({ jaw: 0.9 }));
  for (let i = 0; i < 10; i += 1) push(FRAME_MS, faceAt());
  fixtures.push({
    name: "head_blink_mouth",
    description: "Neutral calibration, then one blink, then an open mouth.",
    fps: FPS,
    mirrored: true,
    calibrationMs,
    frames,
  });
}

/* ---------- Body / pose fixtures ---------- */

function poseLandmarks(options = {}) {
  const vis = options.visibility ?? 0.95;
  const wristVis = options.wristVisibility ?? vis;
  const raw = {
    0: [0.5, 0.3, 0, vis],
    11: [0.4, options.leftShoulderY ?? 0.5, 0, vis],
    12: [0.6, options.rightShoulderY ?? 0.5, 0, vis],
    13: [0.36, 0.62, 0, vis],
    14: [0.64, 0.62, 0, vis],
    15: [0.35, options.leftWristY ?? 0.72, 0, wristVis],
    16: [0.65, options.rightWristY ?? 0.72, 0, wristVis],
    23: [0.44, 0.9, 0, vis],
    24: [0.56, 0.9, 0, vis],
  };
  const landmarks = {};
  for (const [index, [x, y, z, visibility]] of Object.entries(raw)) {
    landmarks[index] = [round(x, 4), round(y, 4), round(z, 4), round(visibility, 3)];
  }
  return landmarks;
}

function poseFrame(t, options) {
  return { t: Math.round(t), hands: [], pose: { landmarks: poseLandmarks(options), score: 0.99 } };
}

// 16. Raise left arm, then lose wrist visibility.
{
  const frames = [];
  const raised = { leftWristY: 0.28 };
  for (let i = 0; i < 10; i += 1) frames.push(poseFrame(i * FRAME_MS, {}));
  const raiseStart = 10;
  for (let i = 0; i <= 35; i += 1) frames.push(poseFrame((raiseStart + i) * FRAME_MS, raised));
  const dropStart = raiseStart + 36;
  // Left wrist becomes occluded while the arm is still raised.
  for (let i = 0; i <= 24; i += 1) {
    frames.push(poseFrame((dropStart + i) * FRAME_MS, { ...raised, wristVisibility: 0.1 }));
  }
  const afterInvisible = dropStart + 25;
  // Visibility returns with both arms lowered.
  for (let i = 0; i < 24; i += 1) frames.push(poseFrame((afterInvisible + i) * FRAME_MS, {}));
  fixtures.push({
    name: "pose_arm_visibility_drop",
    description:
      "Left arm rises, then the wrist drops below the visibility threshold so the gesture is cancelled.",
    fps: FPS,
    mirrored: true,
    frames,
  });
}

// 17. Lean to the left, then stand upright again.
{
  const frames = [];
  for (let i = 0; i < 10; i += 1) frames.push(poseFrame(i * FRAME_MS, {}));
  const leanStart = 10;
  for (let i = 0; i <= 28; i += 1) frames.push(poseFrame((leanStart + i) * FRAME_MS, { leftShoulderY: 0.57 }));
  const uprightStart = leanStart + 29;
  for (let i = 0; i < 32; i += 1) frames.push(poseFrame((uprightStart + i) * FRAME_MS, {}));
  fixtures.push({
    name: "pose_lean_left",
    description: "Shoulders tilt toward the subject's left and return upright.",
    fps: FPS,
    mirrored: true,
    frames,
  });
}

// 18. Static pose accuracy segments (five core poses).
{
  const corePoses = ["open_palm", "closed_fist", "index_point", "pinch", "peace"];
  const segments = corePoses.map((gesture) => {
    const segmentFrames = [];
    for (let i = 0; i < 15; i += 1) {
      segmentFrames.push(frame(i * FRAME_MS, [handAt(gesture, "Right", 0.5, 0.62)]));
    }
    return { gesture, frames: segmentFrames };
  });
  await writeFile(
    join(outDir, "pose_accuracy.json"),
    `${JSON.stringify({ description: "Steady frames for the five core static poses.", fps: FPS, segments }, null, 0)}\n`,
  );
}

for (const fixture of fixtures) {
  await writeFile(join(outDir, `${fixture.name}.json`), `${JSON.stringify(fixture, null, 0)}\n`);
}

// Diagnostic summary for tuning feature thresholds.
const diagnostic = {};
for (const pose of Object.keys(POSE_SPECS)) {
  const w = buildWorld(pose);
  const straightness = (chain) => {
    let path = 0;
    for (let i = 1; i < chain.length; i += 1) {
      const a = w[chain[i - 1]];
      const b = w[chain[i]];
      path += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }
    const a = w[chain[0]];
    const b = w[chain[chain.length - 1]];
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / path;
  };
  diagnostic[pose] = {
    thumb: round(straightness([1, 2, 3, 4]), 3),
    index: round(straightness([5, 6, 7, 8]), 3),
    middle: round(straightness([9, 10, 11, 12]), 3),
    ring: round(straightness([13, 14, 15, 16]), 3),
    pinky: round(straightness([17, 18, 19, 20]), 3),
    pinchDistance: round(
      Math.hypot(w[4][0] - w[8][0], w[4][1] - w[8][1], w[4][2] - w[8][2]),
      3,
    ),
  };
}
console.log(`Generated ${fixtures.length + 1} fixture files in src/gesture/__fixtures__/`);
console.log(JSON.stringify(diagnostic, null, 2));

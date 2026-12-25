/** Pure particle target math for Motion Playground. No DOM or React. */

export type ParticleTarget = "sphere" | "torus" | "ring" | "free";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildTargets(kind: ParticleTarget, count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const rand = mulberry32(0x6d4e2f);
  for (let i = 0; i < count; i += 1) {
    let x: number;
    let y: number;
    let z: number;
    if (kind === "sphere") {
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 1.65 * (0.9 + rand() * 0.1);
      x = r * Math.sin(phi) * Math.cos(theta);
      y = r * Math.sin(phi) * Math.sin(theta);
      z = r * Math.cos(phi);
    } else if (kind === "torus") {
      const u = rand() * Math.PI * 2;
      const v = rand() * Math.PI * 2;
      const major = 1.3;
      const minor = 0.48 * (0.7 + rand() * 0.3);
      x = (major + minor * Math.cos(v)) * Math.cos(u);
      y = (major + minor * Math.cos(v)) * Math.sin(u);
      z = minor * Math.sin(v);
    } else if (kind === "ring") {
      const u = rand() * Math.PI * 2;
      const r = 1.7 + (rand() - 0.5) * 0.22;
      x = r * Math.cos(u);
      y = r * Math.sin(u);
      z = (rand() - 0.5) * 0.3;
    } else {
      x = (rand() - 0.5) * 5.2;
      y = (rand() - 0.5) * 3.4;
      z = (rand() - 0.5) * 3.0;
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}

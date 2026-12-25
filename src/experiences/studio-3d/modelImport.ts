import type * as THREE from "three";

/** Maximum accepted local model size (bytes). */
export const MAX_MODEL_BYTES = 20 * 1024 * 1024;

export type ModelKind = "glb" | "gltf";

export type ModelCheck =
  | { ok: true; kind: ModelKind }
  | { ok: false; error: string };

/** Checks the file name, size, and (for .gltf) rejects external references. */
export function checkModelFile(name: string, size: number, jsonText?: string): ModelCheck {
  const lower = name.toLowerCase();
  const kind: ModelKind | null = lower.endsWith(".glb")
    ? "glb"
    : lower.endsWith(".gltf")
      ? "gltf"
      : null;
  if (!kind) return { ok: false, error: "Use a .glb or .gltf file." };
  if (size <= 0) return { ok: false, error: "The file is empty." };
  if (size > MAX_MODEL_BYTES) return { ok: false, error: "The model is larger than 20 MB." };
  if (kind === "gltf") {
    if (typeof jsonText !== "string") return { ok: false, error: "The .gltf file could not be read." };
    const check = checkGltfJson(jsonText);
    if (!check.ok) return check;
  }
  return { ok: true, kind };
}

/** A .gltf file may only use embedded data: URIs, so it never fetches network resources. */
export function checkGltfJson(jsonText: string): { ok: true } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: "The .gltf file is not valid JSON." };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, error: "The .gltf file is not a model." };
  }
  const model = data as {
    asset?: { version?: unknown };
    buffers?: Array<{ uri?: unknown }>;
    images?: Array<{ uri?: unknown }>;
  };
  if (!model.asset || typeof model.asset.version !== "string") {
    return { ok: false, error: "The .gltf file has no asset version." };
  }
  const entries = [...(model.buffers ?? []), ...(model.images ?? [])];
  for (const entry of entries) {
    if (entry && typeof entry.uri === "string" && !entry.uri.startsWith("data:")) {
      return { ok: false, error: "External model references are not allowed. Embed the resources in the file." };
    }
  }
  return { ok: true };
}

/** Disposes geometries, materials, and textures under a loaded object. */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as unknown as {
      geometry?: { dispose?: () => void };
      material?: unknown;
    };
    mesh.geometry?.dispose?.();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      if (!material || typeof material !== "object") continue;
      const record = material as Record<string, unknown>;
      for (const value of Object.values(record)) {
        const texture = value as { isTexture?: boolean; dispose?: () => void } | null;
        if (texture && texture.isTexture && typeof texture.dispose === "function") {
          texture.dispose();
        }
      }
      const disposable = material as { dispose?: () => void };
      disposable.dispose?.();
    }
  });
}

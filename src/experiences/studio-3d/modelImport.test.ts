import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { checkGltfJson, checkModelFile, disposeObject3D, MAX_MODEL_BYTES } from "./modelImport";

describe("safe local model import", () => {
  it("accepts .glb within the size limit", () => {
    expect(checkModelFile("scene.glb", 1024)).toEqual({ ok: true, kind: "glb" });
    expect(checkModelFile("SCENE.GLB", MAX_MODEL_BYTES)).toEqual({ ok: true, kind: "glb" });
  });

  it("rejects wrong extensions, empty files, and oversized models", () => {
    expect(checkModelFile("scene.obj", 1024).ok).toBe(false);
    expect(checkModelFile("scene.glb", 0).ok).toBe(false);
    const big = checkModelFile("scene.glb", MAX_MODEL_BYTES + 1);
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.error).toMatch(/20 MB/);
  });

  it("accepts embedded .gltf and rejects external references", () => {
    const embedded = JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ uri: "data:application/octet-stream;base64,AAAA" }],
      images: [{ uri: "data:image/png;base64,AAAA" }],
    });
    expect(checkModelFile("model.gltf", 512, embedded)).toEqual({ ok: true, kind: "gltf" });

    const externalBuffer = JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ uri: "https://example.com/model.bin" }],
    });
    const result = checkModelFile("model.gltf", 512, externalBuffer);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/External model references/);

    const externalImage = JSON.stringify({
      asset: { version: "2.0" },
      images: [{ uri: "texture.png" }],
    });
    expect(checkGltfJson(externalImage).ok).toBe(false);
    expect(checkGltfJson("{not json").ok).toBe(false);
  });

  it("disposes geometries, materials, and textures under an object", () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const texture = new THREE.Texture();
    const material = new THREE.MeshStandardMaterial({ map: texture });
    const mesh = new THREE.Mesh(geometry, material);
    const group = new THREE.Group();
    group.add(mesh);
    const geometrySpy = vi.spyOn(geometry, "dispose");
    const materialSpy = vi.spyOn(material, "dispose");
    const textureSpy = vi.spyOn(texture, "dispose");

    disposeObject3D(group);

    expect(geometrySpy).toHaveBeenCalledOnce();
    expect(materialSpy).toHaveBeenCalledOnce();
    expect(textureSpy).toHaveBeenCalledOnce();
  });
});

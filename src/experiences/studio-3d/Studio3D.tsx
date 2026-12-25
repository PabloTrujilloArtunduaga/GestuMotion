import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Button } from "../../components/Button";
import { InspectorRail } from "../../components/InspectorRail";
import { StageOverlay } from "../../components/StageOverlay";
import type { HandTrack } from "../../gesture/types";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";
import { checkModelFile, disposeObject3D, MAX_MODEL_BYTES } from "./modelImport";

const PALM_INDICES = [0, 5, 9, 13, 17];

type ShapeKind = "torus-knot" | "faceted-cube" | "sphere-assembly";
type LightingPreset = "studio" | "rim" | "soft";
type Mode = "idle" | "rotate" | "scale";

const SHAPES: Array<{ id: ShapeKind; label: string }> = [
  { id: "torus-knot", label: "Torus Knot" },
  { id: "faceted-cube", label: "Faceted Cube" },
  { id: "sphere-assembly", label: "Sphere Assembly" },
];

const LIGHTING: Array<{ id: LightingPreset; label: string }> = [
  { id: "studio", label: "Studio" },
  { id: "rim", label: "Rim" },
  { id: "soft", label: "Soft" },
];

const MATERIAL_COLORS = ["#edeff2", "#e85d3f", "#2fa89b", "#d99b26", "#8b94a3"];

function pickHand(hands: readonly HandTrack[]): HandTrack | undefined {
  return hands.find((hand) => hand.handedness === "Right") ?? hands[0];
}

function palmCenter(hand: HandTrack): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let count = 0;
  for (const index of PALM_INDICES) {
    const point = hand.landmarks[index];
    if (!point) continue;
    x += point.x;
    y += point.y;
    count += 1;
  }
  return count ? { x: x / count, y: y / count } : { x: 0.5, y: 0.5 };
}

function isPinching(hand: HandTrack | undefined): boolean {
  return Boolean(hand && hand.gestureId === "pinch" && hand.state === "active");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function OrbitRig({ resetRef }: { resetRef: MutableRefObject<(() => void) | null> }) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.5;
    controls.maxDistance = 12;
    controlsRef.current = controls;
    resetRef.current = () => controls.reset();
    return () => {
      controls.dispose();
      controlsRef.current = null;
      resetRef.current = null;
    };
  }, [camera, gl, resetRef]);

  useFrame(() => {
    controlsRef.current?.update();
  });

  return null;
}

interface RigProps {
  runtime: { buffer: { hands: HandTrack[] } };
  resetRef: MutableRefObject<(() => void) | null>;
  orbitResetRef: MutableRefObject<(() => void) | null>;
  onModeChange: (mode: Mode) => void;
  imported: THREE.Object3D | null;
}

/**
 * Mutates the object transform in useFrame from the mutable tracking buffer.
 * React state is never updated per frame.
 */
function ObjectRig({ runtime, resetRef, orbitResetRef, onModeChange, imported }: RigProps) {
  const groupRef = useRef<THREE.Group>(null);
  const scaleRef = useRef(1);
  const prevHandRef = useRef<{ x: number; y: number } | null>(null);
  const prevTwoDistRef = useRef<number | null>(null);
  const velocityRef = useRef({ x: 0, y: 0 });
  const lastReportedRef = useRef<Mode>("idle");
  const resetAll = useCallback(() => {
    const group = groupRef.current;
    if (group) {
      group.quaternion.identity();
      group.scale.setScalar(1);
    }
    scaleRef.current = 1;
    prevHandRef.current = null;
    prevTwoDistRef.current = null;
    velocityRef.current = { x: 0, y: 0 };
    orbitResetRef.current?.();
  }, [orbitResetRef]);

  useEffect(() => {
    resetRef.current = resetAll;
    return () => {
      if (resetRef.current === resetAll) resetRef.current = null;
    };
  }, [resetRef, resetAll]);

  useEffect(() => {
    resetAll();
  }, [imported, resetAll]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const group = groupRef.current;
      if (!group) return;
      const step = Math.PI / 24;
      const q = new THREE.Quaternion();
      let handled = true;
      switch (event.key) {
        case "ArrowLeft":
          q.setFromEuler(new THREE.Euler(0, -step, 0));
          group.quaternion.premultiply(q);
          break;
        case "ArrowRight":
          q.setFromEuler(new THREE.Euler(0, step, 0));
          group.quaternion.premultiply(q);
          break;
        case "ArrowUp":
          q.setFromEuler(new THREE.Euler(-step, 0, 0));
          group.quaternion.premultiply(q);
          break;
        case "ArrowDown":
          q.setFromEuler(new THREE.Euler(step, 0, 0));
          group.quaternion.premultiply(q);
          break;
        case "+":
        case "=":
          scaleRef.current = clamp(scaleRef.current * 1.08, 0.4, 3.5);
          break;
        case "-":
        case "_":
          scaleRef.current = clamp(scaleRef.current / 1.08, 0.4, 3.5);
          break;
        case "r":
        case "R":
          resetAll();
          break;
        default:
          handled = false;
      }
      if (handled) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resetAll]);

  useFrame((_state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const dt = clamp(delta, 0.001, 0.05);
    const hands = runtime.buffer.hands;
    const right = pickHand(hands);
    const left = hands.find((hand) => hand !== right);

    let nextMode: Mode = "idle";
    const q = new THREE.Quaternion();

    if (right && left) {
      nextMode = "scale";
      const a = palmCenter(right);
      const b = palmCenter(left);
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (prevTwoDistRef.current !== null && dist > 0.01 && prevTwoDistRef.current > 0.01) {
        const ratio = dist / prevTwoDistRef.current;
        scaleRef.current = clamp(scaleRef.current * clamp(ratio, 0.9, 1.1), 0.4, 3.5);
      }
      prevTwoDistRef.current = dist;
      prevHandRef.current = null;
      velocityRef.current = { x: 0, y: 0 };
    } else {
      prevTwoDistRef.current = null;
      if (right && isPinching(right)) {
        nextMode = "rotate";
        const hand = palmCenter(right);
        const prev = prevHandRef.current;
        if (prev) {
          const dx = (hand.x - prev.x) * 4.2;
          const dy = (hand.y - prev.y) * 4.2;
          q.setFromEuler(new THREE.Euler(dy, dx, 0));
          group.quaternion.premultiply(q).normalize();
          velocityRef.current.x = dx / dt;
          velocityRef.current.y = dy / dt;
        }
        prevHandRef.current = hand;
      } else {
        prevHandRef.current = null;
        // Inertia: keep rotating briefly after the pinch opens, then damp to zero.
        const vx = velocityRef.current.x;
        const vy = velocityRef.current.y;
        if (Math.abs(vx) > 0.001 || Math.abs(vy) > 0.001) {
          q.setFromEuler(new THREE.Euler(vy * dt, vx * dt, 0));
          group.quaternion.premultiply(q).normalize();
          const damping = Math.exp(-3.5 * dt);
          velocityRef.current.x *= damping;
          velocityRef.current.y *= damping;
        }
      }
    }

    // Smooth scale changes; keeps the last transform when tracking is lost.
    const currentScale = group.scale.x;
    const nextScale = currentScale + (scaleRef.current - currentScale) * Math.min(1, dt * 12);
    if (Math.abs(nextScale - 1) > 0.0005 || Math.abs(currentScale - 1) > 0.0005) {
      group.scale.setScalar(nextScale);
    }

    if (nextMode !== lastReportedRef.current) {
      lastReportedRef.current = nextMode;
      onModeChange(nextMode);
    }
  });

  return (
    <group ref={groupRef}>
      {imported ? <primitive object={imported} /> : null}
    </group>
  );
}

interface SceneContentsProps {
  runtime: { buffer: { hands: HandTrack[] } };
  shape: ShapeKind;
  material: { color: string; roughness: number; metalness: number };
  lighting: LightingPreset;
  imported: THREE.Object3D | null;
  resetRef: MutableRefObject<(() => void) | null>;
  onModeChange: (mode: Mode) => void;
  orbitResetRef: MutableRefObject<(() => void) | null>;
}

function SceneContents({
  runtime,
  shape,
  material,
  lighting,
  imported,
  resetRef,
  onModeChange,
  orbitResetRef,
}: SceneContentsProps) {
  return (
    <>
      <color attach="background" args={["#111214"]} />
      {lighting === "studio" ? (
        <>
          <ambientLight intensity={0.35} />
          <directionalLight position={[4, 6, 5]} intensity={2.2} color="#fff4ea" />
          <directionalLight position={[-5, -2, -3]} intensity={0.6} color="#2fa89b" />
        </>
      ) : null}
      {lighting === "rim" ? (
        <>
          <ambientLight intensity={0.12} />
          <directionalLight position={[5, 2, -4]} intensity={2.6} color="#e85d3f" />
          <directionalLight position={[-5, -3, 3]} intensity={2.2} color="#2fa89b" />
          <directionalLight position={[0, 6, 2]} intensity={0.5} color="#edeff2" />
        </>
      ) : null}
      {lighting === "soft" ? (
        <>
          <hemisphereLight args={["#dfe4ec", "#22252b", 1.1]} />
          <ambientLight intensity={0.55} />
          <directionalLight position={[2, 4, 6]} intensity={1.1} color="#ffffff" />
        </>
      ) : null}

      <OrbitRig resetRef={orbitResetRef} />
      <ObjectRig
        runtime={runtime}
        resetRef={resetRef}
        orbitResetRef={orbitResetRef}
        onModeChange={onModeChange}
        imported={imported}
      />

      {!imported ? (
        <group>
          {shape === "torus-knot" ? (
            <mesh>
              <torusKnotGeometry args={[1.15, 0.36, 160, 28]} />
              <meshStandardMaterial
                color={material.color}
                roughness={material.roughness}
                metalness={material.metalness}
              />
            </mesh>
          ) : null}
          {shape === "faceted-cube" ? (
            <mesh>
              <boxGeometry args={[1.7, 1.7, 1.7, 2, 2, 2]} />
              <meshStandardMaterial
                color={material.color}
                roughness={material.roughness}
                metalness={material.metalness}
                flatShading
              />
            </mesh>
          ) : null}
          {shape === "sphere-assembly" ? (
            <group>
              <mesh>
                <icosahedronGeometry args={[1.05, 1]} />
                <meshStandardMaterial
                  color={material.color}
                  roughness={material.roughness}
                  metalness={material.metalness}
                  flatShading
                />
              </mesh>
              {[0, 1, 2, 3].map((index) => {
                const angle = (index / 4) * Math.PI * 2;
                return (
                  <mesh key={index} position={[Math.cos(angle) * 1.7, Math.sin(angle) * 1.7, 0]}>
                    <sphereGeometry args={[0.22, 20, 16]} />
                    <meshStandardMaterial
                      color={index % 2 === 0 ? "#2fa89b" : "#e85d3f"}
                      roughness={0.45}
                      metalness={0.25}
                    />
                  </mesh>
                );
              })}
            </group>
          ) : null}
        </group>
      ) : null}
    </>
  );
}

/** 3D Manipulation Studio: lazy R3F / Three.js viewport with hand and pointer controls. */
export default function Studio3D() {
  const runtime = useRuntime();
  const webgl2 = runtime.capabilities.webgl2;
  const resetRef = useRef<(() => void) | null>(null);
  const orbitResetRef = useRef<(() => void) | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importedRef = useRef<THREE.Object3D | null>(null);

  const [open, setOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1024,
  );
  const [shape, setShape] = useState<ShapeKind>("torus-knot");
  const [lighting, setLighting] = useState<LightingPreset>("studio");
  const [color, setColor] = useState(MATERIAL_COLORS[0]);
  const [roughness, setRoughness] = useState(0.4);
  const [metalness, setMetalness] = useState(0.35);
  const [mode, setMode] = useState<Mode>("idle");
  const [handConnected, setHandConnected] = useState(false);
  const [imported, setImported] = useState<THREE.Object3D | null>(null);
  const [importedName, setImportedName] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);

  const material = useMemo(() => ({ color, roughness, metalness }), [color, roughness, metalness]);

  useEffect(() => {
    return () => {
      const current = importedRef.current;
      if (current) disposeObject3D(current);
      importedRef.current = null;
    };
  }, []);

  useEffect(() => {
    return runtime.eventBus.on("ACTION_TRIGGERED", (event) => {
      if (event.actionId === "studio.reset") resetRef.current?.();
    });
  }, [runtime]);

  // Low-frequency hand presence indicator (not per frame).
  useEffect(() => {
    const id = window.setInterval(() => {
      const active = runtime.buffer.hands.length > 0;
      setHandConnected((prev) => (prev === active ? prev : active));
    }, 400);
    return () => window.clearInterval(id);
  }, [runtime]);

  const loadFile = useCallback(async (file: File) => {
    setImportError(null);
    const lower = file.name.toLowerCase();
    let jsonText: string | undefined;
    if (lower.endsWith(".gltf") && file.size <= MAX_MODEL_BYTES) {
      try {
        jsonText = await file.text();
      } catch {
        jsonText = undefined;
      }
    }
    const check = checkModelFile(file.name, file.size, jsonText);
    if (!check.ok) {
      setImportError(check.error);
      return;
    }
    setImporting(true);
    try {
      const payload: ArrayBuffer | string = check.kind === "glb" ? await file.arrayBuffer() : (jsonText as string);
      const loader = new GLTFLoader();
      const root = await new Promise<THREE.Object3D>((resolve, reject) => {
        loader.parse(
          payload,
          "",
          (gltf) => resolve(gltf.scene),
          (error) => reject(error instanceof Error ? error : new Error("The model could not be parsed.")),
        );
      });
      if (importedRef.current) disposeObject3D(importedRef.current);
      importedRef.current = root;
      setImported(root);
      setImportedName(file.name);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "The model could not be loaded.");
    } finally {
      setImporting(false);
    }
  }, []);

  const clearImported = () => {
    if (importedRef.current) {
      disposeObject3D(importedRef.current);
      importedRef.current = null;
    }
    setImported(null);
    setImportedName(null);
    resetRef.current?.();
  };

  const modeLabel = mode === "scale" ? "Two-hand scale" : mode === "rotate" ? "Grab · rotate" : "Idle";
  const modeTone = mode === "idle" ? "idle" : mode === "rotate" ? "active" : "lock";

  if (!webgl2) {
    return (
      <div className="view creative">
        <div className="stage">
          <StageOverlay
            kind="error"
            eyebrow="WEBGL"
            title="WebGL2 is not available"
            actions={
              <Button onClick={() => useUiStore.getState().setView("gallery")}>Back to Experiences</Button>
            }
          >
            The 3D Manipulation Studio needs WebGL2. Turn on hardware acceleration or use a newer
            browser.
          </StageOverlay>
        </div>
      </div>
    );
  }

  return (
    <div className="view creative">
      <div
        className={`stage creative__stage creative__stage--drop${dragging ? " is-dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files?.[0];
          if (file) void loadFile(file);
        }}
      >
        <Canvas
          className="creative__gl"
          dpr={[1, 2]}
          camera={{ position: [0, 0, 6], fov: 45 }}
          gl={{ antialias: true, alpha: false }}
        >
          <SceneContents
            runtime={runtime}
            shape={shape}
            material={material}
            lighting={lighting}
            imported={imported}
            resetRef={resetRef}
            orbitResetRef={orbitResetRef}
            onModeChange={setMode}
          />
        </Canvas>

        <div className="creative__toolbar" role="toolbar" aria-label="3D viewport controls">
          <span className={`creative__mode creative__mode--${modeTone}`} role="status">
            {modeLabel}
          </span>
          <span className="gm-mono creative__toolbar-note">
            {handConnected ? "Hand + pointer" : "Pointer / keyboard"}
          </span>
          <Button size="sm" variant="ghost" onClick={() => resetRef.current?.()}>
            Reset View
          </Button>
          <Button size="sm" onClick={() => fileInputRef.current?.click()} loading={importing}>
            Import .glb
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
            className="gm-visually-hidden"
            aria-label="Import local 3D model"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void loadFile(file);
            }}
          />
        </div>

        {dragging ? (
          <div className="creative__drop-overlay" aria-hidden="true">
            Drop a .glb or .gltf file <span>(max 20 MB, local only)</span>
          </div>
        ) : null}
        {importError ? (
          <div className="creative__alert" role="alert">
            {importError}
          </div>
        ) : null}
      </div>

      <InspectorRail open={open} title="3D Studio" onToggle={() => setOpen((value) => !value)}>
        <section className="inspector__section" aria-label="Object">
          <h2 className="inspector__section-title">Object</h2>
          <div className="creative__chips" role="group" aria-label="Built-in object">
            {SHAPES.map((item) => (
              <button
                key={item.id}
                type="button"
                className="dev-chip"
                aria-pressed={!imported && shape === item.id}
                disabled={Boolean(imported)}
                onClick={() => setShape(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {importedName ? (
            <div className="creative__file-row">
              <span className="gm-mono creative__filename" title={importedName}>
                {importedName}
              </span>
              <Button size="sm" variant="ghost" onClick={clearImported}>
                Remove
              </Button>
            </div>
          ) : (
            <p className="creative__note">
              Drop a local .glb or .gltf on the stage, or use Import .glb. Files stay in this browser.
            </p>
          )}
        </section>

        <section className="inspector__section" aria-label="Material">
          <h2 className="inspector__section-title">Material</h2>
          <div className="pigment-row" role="group" aria-label="Material color">
            {MATERIAL_COLORS.map((item) => (
              <button
                key={item}
                type="button"
                className="pigment"
                style={{ background: item }}
                aria-label={`Material color ${item}`}
                aria-pressed={color === item}
                onClick={() => setColor(item)}
              />
            ))}
          </div>
          <label className="creative__field">
            <span>
              Roughness <span className="gm-mono">{roughness.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={roughness}
              aria-label="Roughness"
              onChange={(event) => setRoughness(Number(event.target.value))}
            />
          </label>
          <label className="creative__field">
            <span>
              Metalness <span className="gm-mono">{metalness.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={metalness}
              aria-label="Metalness"
              onChange={(event) => setMetalness(Number(event.target.value))}
            />
          </label>
        </section>

        <section className="inspector__section" aria-label="Lighting">
          <h2 className="inspector__section-title">Lighting</h2>
          <div className="creative__chips" role="group" aria-label="Lighting preset">
            {LIGHTING.map((item) => (
              <button
                key={item.id}
                type="button"
                className="dev-chip"
                aria-pressed={lighting === item.id}
                onClick={() => setLighting(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="creative__note">
            Pinch to grab and rotate · two hands to scale · drag to orbit · arrow keys rotate ·
            +/− scale · R resets. Tracking loss keeps the last transform.
          </p>
        </section>
      </InspectorRail>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { WebGLRenderer } from "three";
import { Button } from "../../components/Button";
import { InspectorRail } from "../../components/InspectorRail";
import { StageOverlay } from "../../components/StageOverlay";
import type { HandTrack } from "../../gesture/types";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";
import { buildTargets, mulberry32 } from "./sim";
import type { ParticleTarget } from "./sim";

const PALM_INDICES = [0, 5, 9, 13, 17];

const TARGETS: Array<{ id: ParticleTarget; label: string }> = [
  { id: "sphere", label: "Sphere" },
  { id: "torus", label: "Torus" },
  { id: "ring", label: "Ring" },
  { id: "free", label: "Free Field" },
];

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

interface PointerState {
  x: number;
  y: number;
  active: boolean;
  down: boolean;
}

interface FieldProps {
  runtime: { buffer: { hands: HandTrack[] } };
  target: ParticleTarget;
  count: number;
  paused: boolean;
  pointerRef: MutableRefObject<PointerState>;
  hudRef: MutableRefObject<HTMLSpanElement | null>;
}

/** Instanced particle field. Simulation and matrix updates stay out of React state. */
function ParticleField({ runtime, target, count, paused, pointerRef, hudRef }: FieldProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.IcosahedronGeometry(0.045, 0), []);
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.25 }),
    [],
  );
  const baseTargets = useMemo(() => buildTargets(target, count), [target, count]);
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    const rand = mulberry32(0x91a2b3);
    for (let i = 0; i < count * 3; i += 1) arr[i] = (rand() - 0.5) * 2.5;
    return arr;
  }, [count]);
  const phases = useMemo(() => {
    const arr = new Float32Array(count * 2);
    const rand = mulberry32(0x55aa11);
    for (let i = 0; i < count * 2; i += 1) arr[i] = rand() * Math.PI * 2;
    return arr;
  }, [count]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const stateRef = useRef({
    time: 0,
    prevHand: null as { x: number; y: number } | null,
    velocity: 0,
    pinch: 0,
    lastHud: 0,
    lastText: "",
  });

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const palette = ["#2fa89b", "#e85d3f", "#edeff2", "#d99b26"];
    const rand = mulberry32(0x1234abcd);
    for (let i = 0; i < count; i += 1) {
      color.set(palette[Math.floor(rand() * palette.length)]);
      mesh.setColorAt(i, color);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count, color]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_state, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(0.05, Math.max(0.001, delta));
    const s = stateRef.current;
    if (!paused) s.time += dt;

    const hands = runtime.buffer.hands;
    const hand = pickHand(hands);
    const pointer = pointerRef.current;
    const tracked = Boolean(hand);
    const source = hand
      ? palmCenter(hand)
      : pointer.active
        ? { x: pointer.x, y: pointer.y }
        : null;

    let pinchTarget = 0;
    if (source) {
      const prev = s.prevHand;
      if (prev && !paused) {
        const handVelocity = Math.hypot(source.x - prev.x, source.y - prev.y) / dt;
        s.velocity += (handVelocity - s.velocity) * Math.min(1, dt * 6);
      }
      s.prevHand = paused ? prev : source;
      if (hand) {
        pinchTarget = hand.gestureId === "pinch" && hand.state === "active" ? 1 : Math.min(1, hand.gestureId === "pinch" ? 0.4 : 0);
      } else if (pointer.down) {
        pinchTarget = 1;
      }
    } else {
      s.prevHand = null;
      s.velocity *= Math.exp(-4 * dt);
    }
    s.pinch += (pinchTarget - s.pinch) * Math.min(1, dt * 8);

    const reducedMotion = useUiStore.getState().reducedMotion;
    const energy = Math.min(1, s.velocity * 1.8 + s.pinch * 0.5);
    const centerX = source ? (source.x - 0.5) * 3.2 : 0;
    const centerY = source ? (0.5 - source.y) * 2.2 : 0;
    const radiusScale = 1 + s.pinch * 0.75;
    const swirl = (reducedMotion ? 0.04 : 0.12) + energy * (reducedMotion ? 0.05 : 0.28);
    const speed = reducedMotion ? 0.25 : 0.6 + energy * 1.2;
    const scaleBase = 0.75 + s.pinch * 0.7 + energy * 0.25;
    const spring = 1 - Math.exp(-(2.4 + energy * 3.2) * dt);

    if (!paused) {
      for (let i = 0; i < count; i += 1) {
        const p = i * 3;
        const phase = phases[(i % count) * 2];
        const phase2 = phases[(i % count) * 2 + 1];
        const bx = baseTargets[p] * radiusScale + centerX;
        const by = baseTargets[p + 1] * radiusScale + centerY;
        const bz = baseTargets[p + 2] * radiusScale;
        const wx = Math.sin(s.time * speed + phase) * swirl;
        const wy = Math.cos(s.time * speed * 0.8 + phase2) * swirl;
        positions[p] += (bx + wx - positions[p]) * spring;
        positions[p + 1] += (by + wy - positions[p + 1]) * spring;
        positions[p + 2] += (bz - positions[p + 2]) * spring;
      }
    }

    for (let i = 0; i < count; i += 1) {
      const p = i * 3;
      dummy.position.set(positions[p], positions[p + 1], positions[p + 2]);
      const pulse = 0.85 + 0.15 * Math.sin(s.time * (1.5 + (i % 5) * 0.2) + phases[i]);
      dummy.scale.setScalar(scaleBase * pulse);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;

    // Throttled HUD text (≤ 5 Hz), no React state.
    if (s.time - s.lastHud >= 0.2 || s.lastHud === 0) {
      s.lastHud = s.time;
      const text = tracked
        ? `Hand · energy ${energy.toFixed(2)} · pinch ${s.pinch.toFixed(2)}`
        : pointer.active
          ? `Pointer · energy ${energy.toFixed(2)} · hold to push`
          : "Idle · move a hand over the field, or move the pointer";
      if (text !== s.lastText && hudRef.current) {
        s.lastText = text;
        hudRef.current.textContent = text;
      }
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, count]}
      frustumCulled={false}
    />
  );
}

/** Motion Playground: particle field driven by hand position, velocity, and pinch. */
export default function Playground() {
  const runtime = useRuntime();
  const webgl2 = runtime.capabilities.webgl2;
  const glRef = useRef<WebGLRenderer | null>(null);
  const pointerRef = useRef<PointerState>({ x: 0.5, y: 0.5, active: false, down: false });
  const hudRef = useRef<HTMLSpanElement | null>(null);

  const [open, setOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1024,
  );
  const [target, setTarget] = useState<ParticleTarget>("sphere");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    return runtime.eventBus.on("ACTION_TRIGGERED", (event) => {
      if (event.actionId === "playground.pause") setPaused((value) => !value);
      else if (event.actionId === "playground.nextTarget") {
        setTarget((value) => {
          const index = TARGETS.findIndex((item) => item.id === value);
          return TARGETS[(index + 1) % TARGETS.length].id;
        });
      }
    });
  }, [runtime]);
  const count = runtime.capabilities.tier === "high" ? 1200 : runtime.capabilities.tier === "mid" ? 900 : 500;

  const updatePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      ...pointerRef.current,
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height))),
      active: true,
    };
  };

  const capture = useCallback(() => {
    const canvas = glRef.current?.domElement;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = "gestumotion-motion-playground.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, []);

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
            The Motion Playground needs WebGL2. Turn on hardware acceleration or use a newer
            browser.
          </StageOverlay>
        </div>
      </div>
    );
  }

  return (
    <div className="view creative">
      <div
        className="stage creative__stage"
        onPointerMove={updatePointer}
        onPointerDown={(event) => {
          updatePointer(event);
          pointerRef.current.down = true;
        }}
        onPointerUp={() => {
          pointerRef.current.down = false;
        }}
        onPointerLeave={() => {
          pointerRef.current = { ...pointerRef.current, active: false, down: false };
        }}
      >
        <Canvas
          className="creative__gl"
          dpr={[1, 2]}
          camera={{ position: [0, 0, 6.2], fov: 45 }}
          gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
          onCreated={(state) => {
            glRef.current = state.gl;
          }}
        >
          <color attach="background" args={["#111214"]} />
          <ambientLight intensity={0.5} />
          <directionalLight position={[3, 4, 5]} intensity={2} color="#fff4ea" />
          <directionalLight position={[-4, -2, 2]} intensity={1.1} color="#2fa89b" />
          <directionalLight position={[2, -3, -4]} intensity={0.8} color="#e85d3f" />
          <ParticleField
            runtime={runtime}
            target={target}
            count={count}
            paused={paused}
            pointerRef={pointerRef}
            hudRef={hudRef}
          />
        </Canvas>

        <div className="creative__toolbar" role="toolbar" aria-label="Motion Playground controls">
          <span className="creative__mode creative__mode--idle" role="status">
            <span ref={hudRef} className="gm-mono">
              Idle · move a hand over the field, or move the pointer
            </span>
          </span>
        </div>
      </div>

      <InspectorRail open={open} title="Playground" onToggle={() => setOpen((value) => !value)}>
        <section className="inspector__section" aria-label="Morph target">
          <h2 className="inspector__section-title">Morph Target</h2>
          <div className="creative__chips" role="group" aria-label="Particle shape">
            {TARGETS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="dev-chip"
                aria-pressed={target === item.id}
                onClick={() => setTarget(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="creative__note">
            {count} particles. Hand position moves the field, hand speed adds turbulence, and pinch
            pushes it outward. Pointer drag and hold work without a camera.
          </p>
        </section>

        <section className="inspector__section" aria-label="Playback and capture">
          <h2 className="inspector__section-title">Playback</h2>
          <div className="creative__actions">
            <Button size="sm" onClick={() => setPaused((value) => !value)}>
              {paused ? "Resume" : "Pause"}
            </Button>
            <Button size="sm" variant="primary" onClick={capture}>
              Capture PNG
            </Button>
          </div>
          <p className="creative__note">
            Capture saves the current frame as a PNG on this device. Pause freezes motion for a clean
            still image.
          </p>
        </section>
      </InspectorRail>
    </div>
  );
}

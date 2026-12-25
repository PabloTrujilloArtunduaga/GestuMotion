import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button";
import { InspectorRail } from "../../components/InspectorRail";
import type { HandTrack } from "../../gesture/types";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";
import { catmullRom, clamp01, shouldAppendPoint } from "./geometry";
import type { Point, Stroke, StrokeStyle } from "./geometry";

const PALETTE: Array<{ id: string; label: string; color: string }> = [
  { id: "signal", label: "Vermilion", color: "#e85d3f" },
  { id: "ink", label: "Ink", color: "#edeff2" },
  { id: "lock", label: "Teal", color: "#2fa89b" },
  { id: "warn", label: "Amber", color: "#d99b26" },
  { id: "slate", label: "Slate", color: "#8b94a3" },
];

const COLORS = {
  canvas: "#111214",
  grid: "rgba(44, 48, 56, 0.55)",
  ihair: "#2c3038",
  ink: "#edeff2",
  signal: "#e85d3f",
  lock: "#2fa89b",
  warn: "#d99b26",
};

function pickHand(hands: readonly HandTrack[]): HandTrack | undefined {
  return hands.find((hand) => hand.handedness === "Right") ?? hands[0];
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  active: boolean,
): void {
  if (stroke.points.length === 0) return;
  const points = active ? stroke.points : catmullRom(stroke.points, 8);
  ctx.save();
  ctx.globalAlpha = stroke.opacity;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (points.length === 1) {
    const p = points[0];
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, Math.max(1, stroke.size / 2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(points[0].x * width, points[0].y * height);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i].x * width, points[i].y * height);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawReticle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  drawing: boolean,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  const radius = drawing ? 7 : 10;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - radius - 5, y);
  ctx.lineTo(x - radius + 1, y);
  ctx.moveTo(x + radius - 1, y);
  ctx.lineTo(x + radius + 5, y);
  ctx.moveTo(x, y - radius - 5);
  ctx.lineTo(x, y - radius + 1);
  ctx.moveTo(x, y + radius - 1);
  ctx.lineTo(x, y + radius + 5);
  ctx.stroke();
  if (drawing) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Air Canvas: draw with pinch + index finger, or with pointer / touch as a fallback. */
export default function AirCanvas() {
  const runtime = useRuntime();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const redoRef = useRef<Stroke[]>([]);
  const activeRef = useRef<Stroke | null>(null);
  const pointerRef = useRef<{ x: number; y: number; down: boolean } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const statusRef = useRef<HTMLSpanElement | null>(null);

  const [open, setOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1024,
  );
  const [color, setColor] = useState(PALETTE[0].color);
  const [brushSize, setBrushSize] = useState(6);
  const [opacity, setOpacity] = useState(0.92);
  const [history, setHistory] = useState({ strokes: 0, redo: 0 });

  const styleRef = useRef<StrokeStyle>({ color, size: brushSize, opacity });
  styleRef.current = { color, size: brushSize, opacity };

  const syncHistory = useCallback(() => {
    const strokes = strokesRef.current.length;
    const redo = redoRef.current.length;
    setHistory((prev) => (prev.strokes === strokes && prev.redo === redo ? prev : { strokes, redo }));
    const canvas = canvasRef.current;
    if (canvas) canvas.dataset.strokes = String(strokes);
  }, []);

  const commitActive = useCallback(() => {
    const active = activeRef.current;
    activeRef.current = null;
    if (!active || active.points.length === 0) return;
    strokesRef.current.push(active);
    redoRef.current = [];
    syncHistory();
  }, [syncHistory]);

  const discardActive = useCallback(() => {
    activeRef.current = null;
  }, []);

  const undo = useCallback(() => {
    if (activeRef.current) return;
    const stroke = strokesRef.current.pop();
    if (!stroke) return;
    redoRef.current.push(stroke);
    syncHistory();
  }, [syncHistory]);

  const redo = useCallback(() => {
    if (activeRef.current) return;
    const stroke = redoRef.current.pop();
    if (!stroke) return;
    strokesRef.current.push(stroke);
    syncHistory();
  }, [syncHistory]);

  const clear = useCallback(() => {
    activeRef.current = null;
    strokesRef.current = [];
    redoRef.current = [];
    syncHistory();
  }, [syncHistory]);

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "gestumotion-air-canvas.png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }, []);

  useEffect(() => {
    return runtime.eventBus.on("ACTION_TRIGGERED", (event) => {
      if (event.actionId === "canvas.clear") clear();
      else if (event.actionId === "canvas.undo") undo();
      else if (event.actionId === "canvas.redo") redo();
      else if (event.actionId === "canvas.export") exportPng();
    });
  }, [runtime, clear, undo, redo, exportPng]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    let handWasDrawing = false;
    let lastStatus = "";
    let lastStatusAt = 0;

    const setStatus = (now: number, text: string) => {
      if (now - lastStatusAt < 100 && text === lastStatus) return;
      lastStatus = text;
      lastStatusAt = now;
      if (statusRef.current) statusRef.current.textContent = text;
    };

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(width * dpr);
      const ph = Math.round(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = COLORS.canvas;
      ctx.fillRect(0, 0, width, height);

      // Instrument grid hairlines.
      ctx.save();
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        const x = Math.round((width / 4) * i) + 0.5;
        const y = Math.round((height / 4) * i) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.restore();

      for (const stroke of strokesRef.current) {
        drawStroke(ctx, stroke, width, height, false);
      }

      // Hand input: read the mutable buffer inside the frame loop (no React state).
      const mirror = useUiStore.getState().mirror;
      const hand = pickHand(runtime.buffer.hands);
      let handPoint: Point | null = null;
      let pinching = false;
      let handTracked = false;
      if (hand) {
        handTracked = true;
        const tip = hand.landmarks[8];
        if (tip) {
          handPoint = {
            x: clamp01(mirror ? 1 - tip.x : tip.x),
            y: clamp01(tip.y),
          };
        }
        pinching = hand.gestureId === "pinch" && hand.state === "active";
      }

      if (pinching && handPoint) {
        let active = activeRef.current;
        if (!handWasDrawing || !active) {
          active = { ...styleRef.current, points: [handPoint] };
          activeRef.current = active;
          handWasDrawing = true;
        } else if (shouldAppendPoint(active.points[active.points.length - 1], handPoint)) {
          active.points.push(handPoint);
        }
      } else if (handWasDrawing) {
        handWasDrawing = false;
        if (handTracked) commitActive();
        else discardActive();
      }

      const active = activeRef.current;
      if (active) drawStroke(ctx, active, width, height, true);

      // Reticles: hand pointer first, pointer fallback when no hand.
      if (handPoint) {
        const stateColor = pinching
          ? COLORS.signal
          : hand?.gestureId === "pinch"
            ? COLORS.warn
            : COLORS.lock;
        drawReticle(ctx, handPoint.x * width, handPoint.y * height, stateColor, pinching);
      }
      const pointer = pointerRef.current;
      if (pointer && !handTracked) {
        drawReticle(
          ctx,
          pointer.x * width,
          pointer.y * height,
          pointer.down ? COLORS.signal : COLORS.lock,
          pointer.down,
        );
      }

      const status = handTracked
        ? pinching
          ? "Drawing with pinch"
          : "Hand tracked · pinch to draw"
        : pointer?.down
          ? "Drawing with pointer"
          : "Pointer mode · drag to draw";
      setStatus(now, status);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [runtime, commitActive, discardActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) canvas.dataset.strokes = "0";
  }, []);

  const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp01((event.clientX - rect.left) / Math.max(1, rect.width)),
      y: clamp01((event.clientY - rect.top) / Math.max(1, rect.height)),
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (runtime.buffer.hands.length > 0) return;
    const point = pointFromEvent(event);
    pointerRef.current = { ...point, down: true };
    pointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    activeRef.current = { ...styleRef.current, points: [point] };
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointFromEvent(event);
    if (pointerRef.current && pointerIdRef.current === event.pointerId) {
      pointerRef.current = { ...point, down: pointerRef.current.down };
    } else {
      pointerRef.current = { ...point, down: false };
    }
    const active = activeRef.current;
    if (!active || pointerIdRef.current !== event.pointerId) return;
    if (shouldAppendPoint(active.points[active.points.length - 1], point)) {
      active.points.push(point);
    }
  };

  const endPointer = (event: React.PointerEvent<HTMLCanvasElement>, commit: boolean) => {
    if (pointerIdRef.current !== event.pointerId) return;
    pointerIdRef.current = null;
    if (pointerRef.current) pointerRef.current = { ...pointerRef.current, down: false };
    if (commit) commitActive();
    else discardActive();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onPointerLeave = () => {
    if (pointerRef.current && !pointerRef.current.down) pointerRef.current = null;
  };

  return (
    <div className="view creative">
      <div className="stage creative__stage">
        <canvas
          ref={canvasRef}
          className="stage__canvas creative__canvas"
          aria-label="Air Canvas drawing surface. Draw by pinching with your hand, or drag with a pointer."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => endPointer(event, true)}
          onPointerCancel={(event) => endPointer(event, false)}
          onPointerLeave={onPointerLeave}
        />
        <div className="creative__hud" role="status">
          <span ref={statusRef} className="gm-mono">
            Pointer mode · drag to draw
          </span>
        </div>
      </div>

      <InspectorRail open={open} title="Air Canvas" onToggle={() => setOpen((value) => !value)}>
        <section className="inspector__section" aria-label="Brush">
          <h2 className="inspector__section-title">Brush</h2>
          <div className="pigment-row" role="group" aria-label="Brush color">
            {PALETTE.map((item) => (
              <button
                key={item.id}
                type="button"
                className="pigment"
                style={{ background: item.color }}
                aria-label={item.label}
                aria-pressed={color === item.color}
                onClick={() => setColor(item.color)}
              />
            ))}
          </div>
          <label className="creative__field">
            <span>
              Size <span className="gm-mono">{brushSize} px</span>
            </span>
            <input
              type="range"
              min={1}
              max={24}
              step={1}
              value={brushSize}
              aria-label="Brush size"
              onChange={(event) => setBrushSize(Number(event.target.value))}
            />
          </label>
          <label className="creative__field">
            <span>
              Opacity <span className="gm-mono">{Math.round(opacity * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.02}
              value={opacity}
              aria-label="Brush opacity"
              onChange={(event) => setOpacity(Number(event.target.value))}
            />
          </label>
          <p className="creative__note">
            Strokes use Catmull-Rom smoothing. Pinch to draw; open your hand to lift the brush.
          </p>
        </section>

        <section className="inspector__section" aria-label="History and export">
          <h2 className="inspector__section-title">Canvas</h2>
          <p className="gm-mono creative__count" data-testid="air-canvas-count">
            Strokes: {history.strokes} · Redo: {history.redo}
          </p>
          <div className="creative__actions">
            <Button size="sm" onClick={undo} disabled={history.strokes === 0}>
              Undo
            </Button>
            <Button size="sm" onClick={redo} disabled={history.redo === 0}>
              Redo
            </Button>
            <Button size="sm" variant="ghost" onClick={clear} disabled={history.strokes === 0}>
              Clear
            </Button>
            <Button size="sm" variant="primary" onClick={exportPng}>
              Export PNG
            </Button>
          </div>
          <p className="creative__note">
            Shortcuts: Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z redo. Export saves a PNG on this device.
          </p>
        </section>
      </InspectorRail>
    </div>
  );
}

import { useEffect, useRef } from "react";
import { useRuntime } from "../state/runtimeContext";
import { useUiStore } from "../state/store";
import { DwellTracker } from "./dwell";
import { handPointToCursor, headAnglesToCursor } from "./headCursor";

const TARGET_SELECTOR =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [role="button"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"])';

const RING_RADIUS = 20;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

let targetCounter = 0;
const targetIds = new WeakMap<Element, string>();

function targetIdFor(element: Element): string {
  let id = targetIds.get(element);
  if (!id) {
    targetCounter += 1;
    id = `dwell-${targetCounter}`;
    targetIds.set(element, id);
  }
  return id;
}

function findDwellTarget(element: Element | null): HTMLElement | null {
  if (!element) return null;
  const target = element.closest(TARGET_SELECTOR);
  if (!(target instanceof HTMLElement)) return null;
  if (target.closest(".a11y-layer")) return null;
  return target;
}

function labelFor(target: HTMLElement): string {
  const label =
    target.getAttribute("aria-label") ||
    target.textContent?.replace(/\s+/g, " ").trim() ||
    target.tagName.toLowerCase();
  return label.length > 80 ? `${label.slice(0, 77)}…` : label;
}

interface PointerState {
  has: boolean;
  x: number;
  y: number;
  /** True until the pointer moves far enough after mode start or a manual click. */
  needsMove: boolean;
  anchorX: number;
  anchorY: number;
}

const MOVE_ARM_PX = 8;

/**
 * Global Accessibility Mode layer:
 * - Pointer dwell activation on any interactive control (linear ring progress).
 * - Head (or hand index fingertip) cursor with dwell activation.
 * Renders above the app and never blocks normal keyboard or pointer input.
 */
export function AccessibilityLayer() {
  const runtime = useRuntime();
  const accessibilityMode = useUiStore((s) => s.accessibilityMode);
  const headNavigation = useUiStore((s) => s.headNavigation);
  const dwellMs = useUiStore((s) => s.dwellMs);

  const pointerRingRef = useRef<HTMLDivElement | null>(null);
  const pointerCircleRef = useRef<SVGCircleElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const cursorCircleRef = useRef<SVGCircleElement | null>(null);
  const liveRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accessibilityMode) return;

    const pointer: PointerState = {
      has: false,
      x: 0,
      y: 0,
      needsMove: true,
      anchorX: 0,
      anchorY: 0,
    };
    const pointerDwell = new DwellTracker(dwellMs);
    const cursorDwell = new DwellTracker(dwellMs);
    let rafId = 0;

    const announce = (text: string) => {
      if (liveRef.current) liveRef.current.textContent = text;
    };

    const activate = (target: HTMLElement) => {
      target.click();
      announce(`Activated ${labelFor(target)}`);
    };

    const setRing = (
      container: HTMLDivElement | null,
      circle: SVGCircleElement | null,
      progress: number,
      visible: boolean,
    ) => {
      if (circle) {
        circle.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
        circle.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - progress)}`;
      }
      if (!container) return;
      container.dataset.visible = visible ? "true" : "false";
      container.dataset.progress = progress.toFixed(2);
    };

    const placeRing = (container: HTMLDivElement | null, x: number, y: number) => {
      if (container) {
        container.style.transform = `translate3d(${Math.round(x - 28)}px, ${Math.round(y - 28)}px, 0)`;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const p = pointer;
      if (!p.has) {
        // First movement after the mode starts is a real user move: arm immediately.
        p.has = true;
        p.needsMove = false;
        p.anchorX = event.clientX;
        p.anchorY = event.clientY;
      } else if (
        p.needsMove &&
        Math.hypot(event.clientX - p.anchorX, event.clientY - p.anchorY) > MOVE_ARM_PX
      ) {
        p.needsMove = false;
      }
      p.x = event.clientX;
      p.y = event.clientY;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      // A manual click must not also trigger dwell activation.
      pointerDwell.cancel();
      pointer.needsMove = true;
      pointer.anchorX = event.clientX;
      pointer.anchorY = event.clientY;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      setRing(pointerRingRef.current, pointerCircleRef.current, 0, false);
    };

    const onPointerGone = () => {
      pointer.has = false;
      pointerDwell.reset();
      setRing(pointerRingRef.current, pointerCircleRef.current, 0, false);
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);

      // 1. Pointer dwell on the control under the mouse or pen.
      if (pointer.has && !pointer.needsMove) {
        const under = document.elementFromPoint(pointer.x, pointer.y);
        const target = findDwellTarget(under);
        const update = pointerDwell.update(target ? targetIdFor(target) : null, now);
        const ringVisible = Boolean(target) && (update.progress > 0 || update.activated);
        placeRing(pointerRingRef.current, pointer.x, pointer.y);
        setRing(pointerRingRef.current, pointerCircleRef.current, update.progress, ringVisible);
        if (update.activated && target) activate(target);
      } else {
        setRing(pointerRingRef.current, pointerCircleRef.current, 0, false);
      }

      // 2. Head (then index fingertip fallback) cursor with dwell activation.
      const cursorEl = cursorRef.current;
      if (!headNavigation || !cursorEl) {
        cursorDwell.reset();
        return;
      }
      const buffer = runtime.buffer;
      const face = buffer.face;
      let point = null as { x: number; y: number } | null;
      let source: "head" | "hand" = "head";
      if (face?.detected && face.calibrated) {
        point = headAnglesToCursor(face.angles);
      } else if (buffer.hands.length > 0) {
        const tip = buffer.hands[0].landmarks[8];
        point = handPointToCursor(tip, useUiStore.getState().mirror);
        source = "hand";
      }
      if (!point) {
        cursorDwell.reset();
        cursorEl.dataset.visible = "false";
        setRing(null, cursorCircleRef.current, 0, false);
        return;
      }
      const x = point.x * window.innerWidth;
      const y = point.y * window.innerHeight;
      cursorEl.dataset.visible = "true";
      cursorEl.dataset.source = source;
      cursorEl.style.transform = `translate3d(${Math.round(x - 28)}px, ${Math.round(y - 28)}px, 0)`;
      const under = document.elementFromPoint(x, y);
      const target = findDwellTarget(under);
      const update = cursorDwell.update(target ? targetIdFor(target) : null, now);
      setRing(cursorRef.current, cursorCircleRef.current, update.progress, update.progress > 0 || update.activated);
      if (update.activated && target) activate(target);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointercancel", onPointerGone);
    document.documentElement.addEventListener("pointerleave", onPointerGone);
    window.addEventListener("blur", onPointerGone);
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointercancel", onPointerGone);
      document.documentElement.removeEventListener("pointerleave", onPointerGone);
      window.removeEventListener("blur", onPointerGone);
      if (liveRef.current) liveRef.current.textContent = "";
    };
  }, [accessibilityMode, headNavigation, dwellMs, runtime]);

  return (
    <>
      {accessibilityMode ? (
        <div className="a11y-layer" aria-hidden="true">
          <div className="a11y-ring" ref={pointerRingRef} data-visible="false" data-progress="0">
            <svg viewBox="0 0 56 56" width="56" height="56">
              <circle className="a11y-ring__track" cx="28" cy="28" r={RING_RADIUS} />
              <circle
                className="a11y-ring__progress"
                ref={pointerCircleRef}
                cx="28"
                cy="28"
                r={RING_RADIUS}
                transform="rotate(-90 28 28)"
              />
            </svg>
          </div>
          {headNavigation ? (
            <div className="a11y-cursor" ref={cursorRef} data-visible="false" data-source="head">
              <svg viewBox="0 0 56 56" width="56" height="56">
                <circle className="a11y-ring__track" cx="28" cy="28" r={RING_RADIUS} />
                <circle
                  className="a11y-ring__progress"
                  ref={cursorCircleRef}
                  cx="28"
                  cy="28"
                  r={RING_RADIUS}
                  transform="rotate(-90 28 28)"
                />
                <path className="a11y-cursor__cross" d="M28 22 V34 M22 28 H34" />
              </svg>
            </div>
          ) : null}
        </div>
      ) : null}
      <div ref={liveRef} className="gm-visually-hidden" role="status" aria-live="polite" />
    </>
  );
}

import { useEffect, useRef } from "react";
import { Button } from "../../components/Button";
import { ConfidenceMeter } from "../../components/ConfidenceMeter";
import { InspectorRail } from "../../components/InspectorRail";
import { ModalityToggle } from "../../components/ModalityToggle";
import { StageOverlay } from "../../components/StageOverlay";
import { DEFAULT_GESTURE_CONFIG } from "../../gesture/stateMachine";
import { POSE_LABELS } from "../../gesture/types";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";

/**
 * Motion Workspace (core experience):
 * full-bleed canvas stage + slim calibrated inspector rail.
 * The canvas is drawn imperatively from the mutable TrackingBuffer — zero React
 * re-renders per landmark frame.
 */
export default function Workspace() {
  const runtime = useRuntime();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const cameraStatus = useUiStore((s) => s.cameraStatus);
  const cameraError = useUiStore((s) => s.cameraError);
  const noCameraMode = useUiStore((s) => s.noCameraMode);
  const handsTracked = useUiStore((s) => s.handsTracked);
  const activeGesture = useUiStore((s) => s.activeGesture);
  const mirror = useUiStore((s) => s.mirror);
  const previewVisible = useUiStore((s) => s.previewVisible);
  const skeletonVisible = useUiStore((s) => s.skeletonVisible);
  const inspectorOpen = useUiStore((s) => s.inspectorOpen);

  const setCameraState = useUiStore((s) => s.setCameraState);
  const setNoCameraMode = useUiStore((s) => s.setNoCameraMode);
  const setMirror = useUiStore((s) => s.setMirror);
  const setPreviewVisible = useUiStore((s) => s.setPreviewVisible);
  const setSkeletonVisible = useUiStore((s) => s.setSkeletonVisible);
  const setInspectorOpen = useUiStore((s) => s.setInspectorOpen);
  const setView = useUiStore((s) => s.setView);

  useEffect(() => {
    const canvas = canvasRef.current;
    runtime.setStageCanvas(canvas);
    return () => runtime.setStageCanvas(null);
  }, [runtime]);

  const enableCamera = () => {
    void runtime.enableCamera();
  };

  const continueWithoutCamera = () => {
    setNoCameraMode(true);
    if (cameraStatus === "error") setCameraState("idle", null);
  };

  const overlay = (() => {
    if (cameraStatus === "requesting") {
      return (
        <StageOverlay
          kind="loading"
          eyebrow="CAMERA"
          title="Requesting camera permission"
          loading
        >
          Allow camera access in your browser prompt to begin.
        </StageOverlay>
      );
    }
    if (cameraStatus === "initializing") {
      return (
        <StageOverlay
          kind="loading"
          eyebrow="VISION"
          title="Loading hand tracking model"
          loading
        >
          Loading the self-hosted hand model (about 7 MB). Everything stays on this device.
        </StageOverlay>
      );
    }
    if (cameraStatus === "error") {
      return (
        <StageOverlay
          kind="error"
          eyebrow="CAMERA"
          title="Camera unavailable"
          actions={
            <>
              <Button variant="primary" onClick={enableCamera}>
                Retry Camera
              </Button>
              <Button onClick={continueWithoutCamera}>Continue without Camera</Button>
            </>
          }
        >
          {cameraError ?? "The camera could not be started."}
        </StageOverlay>
      );
    }
    if (cameraStatus === "idle" && !noCameraMode) {
      return (
        <StageOverlay
          kind="onboarding"
          eyebrow="PRIVACY"
          title="Enable your camera to begin"
          list={[
            "Video frames stay in this browser.",
            "Inference runs in a local Web Worker.",
            "Stop any time — the camera light turns off.",
          ]}
          actions={
            <>
              <Button variant="primary" onClick={enableCamera}>
                Enable Camera
              </Button>
              <Button variant="ghost" onClick={() => setNoCameraMode(true)}>
                Continue without Camera
              </Button>
            </>
          }
        >
          Processed locally. Never uploaded.
        </StageOverlay>
      );
    }
    if (cameraStatus === "idle" && noCameraMode) {
      return (
        <StageOverlay
          kind="no_camera"
          eyebrow="NO-CAMERA MODE"
          title="Keyboard mode active"
          list={[
            "Tab and Shift+Tab move between controls.",
            "Enter or Space activates the focused control.",
            "Camera tracking can be enabled at any time.",
          ]}
          actions={
            <>
              <Button variant="primary" onClick={enableCamera}>
                Enable Camera
              </Button>
              <Button variant="ghost" onClick={() => setView("settings")}>
                Open Settings
              </Button>
            </>
          }
        >
          No camera stream is active. Every control remains reachable by keyboard and pointer.
        </StageOverlay>
      );
    }
    return null;
  })();

  const gestureLabel = activeGesture ? POSE_LABELS[activeGesture.gestureId] : "—";
  const gestureMeta = activeGesture
    ? `${activeGesture.handedness} hand · ${activeGesture.state}`
    : "No gesture detected";
  const meterScore = activeGesture?.score ?? 0;
  const meterState = activeGesture?.state ?? "idle";

  return (
    <div className="view workspace">
      <div className="stage">
        <canvas ref={canvasRef} className="stage__canvas" aria-label="Live camera preview and hand skeleton overlay" />
        {overlay}
        {!overlay && cameraStatus === "live" && handsTracked === 0 ? (
          <div className="stage__hint" role="status">
            Show your hand inside the frame to begin
          </div>
        ) : null}
      </div>

      <InspectorRail
        open={inspectorOpen}
        title="Inspector"
        onToggle={() => setInspectorOpen(!inspectorOpen)}
      >
        <section className="inspector__section" aria-label="Active gesture">
          <h2 className="inspector__section-title">Active Gesture</h2>
          <div>
            <div style={{ fontSize: "1.25rem", fontWeight: 500 }}>{gestureLabel}</div>
            <div className="gm-mono" style={{ color: "var(--gm-ink-muted)", fontSize: "var(--gm-text-mono)" }}>
              {gestureMeta}
            </div>
          </div>
          <ConfidenceMeter
            score={meterScore}
            enter={DEFAULT_GESTURE_CONFIG.enter}
            exit={DEFAULT_GESTURE_CONFIG.exit}
            state={meterState}
          />
        </section>

        <section className="inspector__section" aria-label="Modalities">
          <h2 className="inspector__section-title">Modalities</h2>
          <div style={{ display: "flex", gap: "var(--gm-s2)", flexWrap: "wrap" }}>
            <ModalityToggle modality="hand" active disabled />
            <span title="Face tracking is planned for a later release">
              <ModalityToggle modality="face" active={false} disabled />
            </span>
            <span title="Pose tracking is planned for a later release">
              <ModalityToggle modality="pose" active={false} disabled />
            </span>
          </div>
          <p style={{ color: "var(--gm-ink-muted)", fontSize: "var(--gm-text-ui)" }}>
            Hands tracked: <span className="gm-mono">{handsTracked} / 2</span>. Face and Pose
            tracking are planned.
          </p>
        </section>

        <section className="inspector__section" aria-label="Preview options">
          <h2 className="inspector__section-title">Preview</h2>
          <label className="inspector__toggle">
            <input
              type="checkbox"
              checked={previewVisible}
              onChange={(event) => setPreviewVisible(event.target.checked)}
            />
            Camera preview
          </label>
          <label className="inspector__toggle">
            <input
              type="checkbox"
              checked={skeletonVisible}
              onChange={(event) => setSkeletonVisible(event.target.checked)}
            />
            Skeleton overlay
          </label>
          <label className="inspector__toggle">
            <input
              type="checkbox"
              checked={mirror}
              onChange={(event) => setMirror(event.target.checked)}
            />
            Mirror preview
          </label>
        </section>
      </InspectorRail>
    </div>
  );
}

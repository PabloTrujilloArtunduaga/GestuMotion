import { useEffect, useRef } from "react";
import { Button } from "../../components/Button";
import { ConfidenceMeter } from "../../components/ConfidenceMeter";
import { InspectorRail } from "../../components/InspectorRail";
import { ModalityToggle } from "../../components/ModalityToggle";
import { StageOverlay } from "../../components/StageOverlay";
import { DEFAULT_GESTURE_CONFIG } from "../../gesture/stateMachine";
import { GESTURE_LABELS } from "../../gesture/types";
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
  const facesTracked = useUiStore((s) => s.facesTracked);
  const poseTracked = useUiStore((s) => s.poseTracked);
  const activeGesture = useUiStore((s) => s.activeGesture);
  const modalities = useUiStore((s) => s.modalities);
  const modalityStatus = useUiStore((s) => s.modalityStatus);
  const modalityError = useUiStore((s) => s.modalityError);
  const mirror = useUiStore((s) => s.mirror);
  const previewVisible = useUiStore((s) => s.previewVisible);
  const skeletonVisible = useUiStore((s) => s.skeletonVisible);
  const inspectorOpen = useUiStore((s) => s.inspectorOpen);
  const qualityNotice = useUiStore((s) => s.qualityNotice);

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

  const gestureLabel = activeGesture ? GESTURE_LABELS[activeGesture.gestureId] : "—";
  const entityLabel = activeGesture
    ? activeGesture.handedness === "Both"
      ? "Both hands"
      : activeGesture.handedness === "Face"
        ? "Face"
        : activeGesture.handedness === "Body"
          ? "Body"
          : `${activeGesture.handedness} hand`
    : "";
  const gestureMeta = activeGesture
    ? `${entityLabel} · ${activeGesture.state}`
    : "No gesture detected";
  const modalityNote = (modality: "face" | "pose"): string | null => {
    if (modalityStatus[modality] === "error") {
      return `${modality === "face" ? "Face" : "Pose"} model failed: ${modalityError[modality] ?? "unknown error"}`;
    }
    if (modalityStatus[modality] === "pending" && modalities[modality]) {
      return `${modality === "face" ? "Face" : "Pose"} loads when the camera starts.`;
    }
    if (modalityStatus[modality] === "unloaded" && modalities[modality]) {
      return `${modality === "face" ? "Face" : "Pose"} unloaded after idle time. Start the camera to reload.`;
    }
    return null;
  };
  const meterScore = activeGesture?.score ?? 0;
  const meterState = activeGesture?.state ?? "idle";

  return (
    <div className="view workspace">
      <div className="stage">
        <canvas ref={canvasRef} className="stage__canvas" aria-label="Live camera preview and hand skeleton overlay" />
        {overlay}
        {qualityNotice ? (
          <div className="stage__quality" role="status">
            {qualityNotice}
          </div>
        ) : null}
        {!overlay &&
        cameraStatus === "live" &&
        handsTracked === 0 &&
        facesTracked === 0 &&
        !poseTracked ? (
          <div className="stage__hint" role="status">
            {modalities.face || modalities.pose
              ? "Show your hand, face, or body inside the frame to begin"
              : "Show your hand inside the frame to begin"}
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
            <ModalityToggle
              modality="face"
              active={modalities.face}
              loading={modalityStatus.face === "loading" || modalityStatus.face === "pending"}
              onToggle={() => runtime.setModality("face", !modalities.face)}
            />
            <ModalityToggle
              modality="pose"
              active={modalities.pose}
              loading={modalityStatus.pose === "loading" || modalityStatus.pose === "pending"}
              onToggle={() => runtime.setModality("pose", !modalities.pose)}
            />
          </div>
          <p style={{ color: "var(--gm-ink-muted)", fontSize: "var(--gm-text-ui)" }}>
            Hands tracked: <span className="gm-mono">{handsTracked} / 2</span> · Face:{" "}
            <span className="gm-mono">{modalities.face ? (facesTracked > 0 ? "detected" : "none") : "off"}</span> ·
            Pose: <span className="gm-mono">{modalities.pose ? (poseTracked ? "detected" : "none") : "off"}</span>
          </p>
          {modalityNote("face") ? (
            <p style={{ color: "var(--gm-ink-muted)", fontSize: "var(--gm-text-ui)" }}>
              {modalityNote("face")}
            </p>
          ) : null}
          {modalityNote("pose") ? (
            <p style={{ color: "var(--gm-ink-muted)", fontSize: "var(--gm-text-ui)" }}>
              {modalityNote("pose")}
            </p>
          ) : null}
          <p style={{ color: "var(--gm-ink-muted)", fontSize: "var(--gm-text-ui)" }}>
            Face and Pose models load on demand only when you turn them on. Head gesture control
            needs a neutral calibration in Settings.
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

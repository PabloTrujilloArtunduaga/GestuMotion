import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button";
import { ThresholdSlider } from "../../components/ThresholdSlider";
import { HEAD_DEAD_ZONE } from "../../gesture/face";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";
import { buildConfigBundle, downloadJson, parseConfigBundle } from "../../storage/configBundle";
import { disableOfflineCache } from "../../offline/offlineCache";
import { localStore } from "../../storage/localStore";
import { clearPreferences } from "../../storage/prefs";

/** Settings & Calibration: camera, smoothing, accessibility, local data, system capability readout. */
export default function Settings() {
  const runtime = useRuntime();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [storageStats, setStorageStats] = useState<string>("Not checked yet");
  const [dataNote, setDataNote] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const persistenceNotice = useUiStore((s) => s.persistenceNotice);

  const cameraStatus = useUiStore((s) => s.cameraStatus);
  const cameraDevices = useUiStore((s) => s.cameraDevices);
  const selectedDeviceId = useUiStore((s) => s.selectedDeviceId);
  const delegate = useUiStore((s) => s.delegate);
  const modelLoadMs = useUiStore((s) => s.modelLoadMs);

  const mirror = useUiStore((s) => s.mirror);
  const previewVisible = useUiStore((s) => s.previewVisible);
  const skeletonVisible = useUiStore((s) => s.skeletonVisible);
  const smoothingMinCutoff = useUiStore((s) => s.smoothingMinCutoff);
  const smoothingBeta = useUiStore((s) => s.smoothingBeta);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const modalities = useUiStore((s) => s.modalities);
  const modalityStatus = useUiStore((s) => s.modalityStatus);
  const modalityError = useUiStore((s) => s.modalityError);
  const calibration = useUiStore((s) => s.calibration);
  const faceHud = useUiStore((s) => s.faceHud);
  const qualityLevel = useUiStore((s) => s.qualityLevel);
  const qualityNotice = useUiStore((s) => s.qualityNotice);
  const accessibilityMode = useUiStore((s) => s.accessibilityMode);
  const dwellMs = useUiStore((s) => s.dwellMs);
  const offlineCache = useUiStore((s) => s.offlineCache);
  const offlineCacheStatus = useUiStore((s) => s.offlineCacheStatus);
  const offlineCacheMessage = useUiStore((s) => s.offlineCacheMessage);
  const setView = useUiStore((s) => s.setView);

  const setSelectedDevice = useUiStore((s) => s.setSelectedDevice);
  const setMirror = useUiStore((s) => s.setMirror);
  const setPreviewVisible = useUiStore((s) => s.setPreviewVisible);
  const setSkeletonVisible = useUiStore((s) => s.setSkeletonVisible);
  const setSmoothing = useUiStore((s) => s.setSmoothing);
  const setReducedMotion = useUiStore((s) => s.setReducedMotion);
  const setOfflineCache = useUiStore((s) => s.setOfflineCache);

  const refreshStorageStats = useCallback(async () => {
    const [definitions, samples, mappings] = await Promise.all([
      localStore.listDefinitions(),
      localStore.listSamples(),
      localStore.listMappings(),
    ]);
    let usage = "";
    try {
      if (navigator.storage && typeof navigator.storage.estimate === "function") {
        const estimate = await navigator.storage.estimate();
        if (typeof estimate.usage === "number" && typeof estimate.quota === "number") {
          usage = `${(estimate.usage / 1048576).toFixed(2)} MB of ${(estimate.quota / 1048576).toFixed(0)} MB used · `;
        }
      }
    } catch {
      usage = "";
    }
    setStorageStats(
      `${usage}${definitions.length} rule(s) · ${samples.length} recording(s) · ${mappings.length} mapping(s) · ${localStore.getMode() === "memory" ? "Memory only" : "IndexedDB"}`,
    );
  }, []);

  useEffect(() => {
    void refreshStorageStats();
  }, [refreshStorageStats]);

  const exportConfiguration = async () => {
    const [definitions, mappings] = await Promise.all([
      localStore.listDefinitions(),
      localStore.listMappings(),
    ]);
    const state = useUiStore.getState();
    const bundle = buildConfigBundle(
      {
        mirror: state.mirror,
        previewVisible: state.previewVisible,
        skeletonVisible: state.skeletonVisible,
        smoothingMinCutoff: state.smoothingMinCutoff,
        smoothingBeta: state.smoothingBeta,
        reducedMotion: state.reducedMotion,
        selectedDeviceId: state.selectedDeviceId,
        modalities: { face: state.modalities.face, pose: state.modalities.pose },
        accessibilityMode: state.accessibilityMode,
        dwellMs: state.dwellMs,
        headNavigation: state.headNavigation,
        offlineCache: state.offlineCache,
      },
      definitions,
      mappings,
    );
    downloadJson("gestumotion-config.json", bundle);
    setDataError(null);
    setDataNote(`Exported ${definitions.length} rule(s) and ${mappings.length} mapping(s) as JSON.`);
  };

  const importConfiguration = async (file: File) => {
    let text: string;
    try {
      text = await file.text();
    } catch {
      setDataError("The file could not be read.");
      setDataNote(null);
      return;
    }
    const parsed = parseConfigBundle(text);
    if (!parsed.ok) {
      setDataError(parsed.error);
      setDataNote(null);
      return;
    }
    const { bundle } = parsed;
    await localStore.importConfig(bundle.gestureDefinitions, bundle.actionMappings);
    const before = useUiStore.getState().modalities;
    useUiStore.getState().applyPreferences(bundle.preferences);
    for (const modality of ["face", "pose"] as const) {
      if (before[modality] !== bundle.preferences.modalities[modality]) {
        runtime.setModality(modality, bundle.preferences.modalities[modality]);
      }
    }
    await runtime.refreshActionMappings();
    await refreshStorageStats();
    setDataError(null);
    setDataNote(
      `Imported ${bundle.gestureDefinitions.length} rule(s) and ${bundle.actionMappings.length} mapping(s).`,
    );
  };

  const deleteAllLocalData = async () => {
    const current = useUiStore.getState();
    for (const modality of ["face", "pose"] as const) {
      if (current.modalities[modality]) runtime.setModality(modality, false);
    }
    clearPreferences();
    await disableOfflineCache();
    await localStore.deleteAll();
    useUiStore.getState().resetLocalState();
    useUiStore.getState().setPersistenceNotice(null);
    await runtime.refreshActionMappings();
    await refreshStorageStats();
    setConfirmingDelete(false);
    setDataError(null);
    setDataNote("All local data deleted from this browser.");
  };

  const cameraLive = cameraStatus === "live" || cameraStatus === "initializing" || cameraStatus === "requesting";
  const cameraStreaming = cameraStatus === "live";
  const calibrating = calibration.status === "calibrating";
  const canCalibrate = cameraStreaming && modalities.face && !calibrating;
  const calibrationStatusLabel = calibrating
    ? `Calibrating ${Math.round(calibration.progress * 100)}% · hold still`
    : calibration.status === "calibrated"
      ? "Calibrated"
      : "Not calibrated";
  const modalityStatusLabel = (modality: "face" | "pose"): string => {
    const enabled = modalities[modality];
    const status = modalityStatus[modality];
    if (status === "error") return `Error: ${modalityError[modality] ?? "model failed to load"}`;
    if (status === "ready") return enabled ? "Loaded" : "Loaded (off)";
    if (status === "loading") return "Loading model…";
    if (status === "unloaded") return enabled ? "Unloaded (idle). Reloads on camera start." : "Unloaded";
    if (status === "pending") return "Waiting for camera";
    return "Off";
  };

  return (
    <div className="view settings">
      <div className="settings__inner">
        <h1 className="settings__title">Settings &amp; Calibration</h1>

        <section className="settings__group" aria-label="Camera and mirroring">
          <h2>Camera &amp; Mirroring</h2>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Camera device</span>
              <small>Choose which webcam to use. The camera light turns off when tracking stops.</small>
            </div>
            <div className="settings__control">
              <select
                aria-label="Camera device"
                value={selectedDeviceId}
                disabled={cameraDevices.length === 0}
                onChange={(event) => {
                  const deviceId = event.target.value;
                  setSelectedDevice(deviceId);
                  if (cameraLive) void runtime.enableCamera(deviceId);
                }}
              >
                {cameraDevices.length === 0 ? <option value="">No camera available</option> : null}
                {cameraDevices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Mirror preview</span>
              <small>Flips the preview and pointer coordinates horizontally for natural movement.</small>
            </div>
            <div className="settings__control">
              <label className="settings__switch">
                <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />
                {mirror ? "On" : "Off"}
              </label>
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Camera preview</span>
              <small>Hide the video feed while keeping skeleton tracking active.</small>
            </div>
            <div className="settings__control">
              <label className="settings__switch">
                <input
                  type="checkbox"
                  checked={previewVisible}
                  onChange={(e) => setPreviewVisible(e.target.checked)}
                />
                {previewVisible ? "On" : "Off"}
              </label>
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Skeleton overlay</span>
              <small>Show landmark vectors on the live stage.</small>
            </div>
            <div className="settings__control">
              <label className="settings__switch">
                <input
                  type="checkbox"
                  checked={skeletonVisible}
                  onChange={(e) => setSkeletonVisible(e.target.checked)}
                />
                {skeletonVisible ? "On" : "Off"}
              </label>
            </div>
          </div>
        </section>

        <section className="settings__group" aria-label="Head calibration">
          <h2>Head Calibration</h2>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Neutral head pose</span>
              <small>
                Head gestures stay off until you calibrate a neutral pose. Hold your head still
                and look straight at the camera for 1.5 seconds.
              </small>
            </div>
            <div className="settings__control">
              <Button variant="primary" size="sm" disabled={!canCalibrate} onClick={() => runtime.startHeadCalibration()}>
                {calibration.status === "calibrated" ? "Recalibrate" : "Calibrate"}
              </Button>
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Calibration state</span>
              <small>
                Dead zone: yaw ±{HEAD_DEAD_ZONE.yaw}°, pitch ±{HEAD_DEAD_ZONE.pitch}°, roll ±
                {HEAD_DEAD_ZONE.roll}°. Smaller movements are ignored.
              </small>
            </div>
            <div className="settings__control gm-mono" role="status">
              {calibrationStatusLabel}
            </div>
          </div>
          {calibrating ? (
            <div
              className="calibration-bar"
              role="progressbar"
              aria-label="Head calibration progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(calibration.progress * 100)}
            >
              <div
                className="calibration-bar__fill"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, calibration.progress))})` }}
              />
            </div>
          ) : null}
          {!modalities.face ? (
            <p className="settings__note">
              Turn on Face in the Workspace inspector to calibrate or recalibrate.
            </p>
          ) : null}
          {modalities.face && !cameraStreaming && !calibrating ? (
            <p className="settings__note">Start the camera to calibrate the neutral pose.</p>
          ) : null}
          {modalities.face && calibrating && calibration.remainingMs === 0 ? (
            <p className="settings__note">No face is detected. Look at the camera to finish calibration.</p>
          ) : null}
          {faceHud ? (
            <p className="settings__note gm-mono" aria-label="Live head angles">
              yaw {faceHud.angles.yaw.toFixed(1)}° · pitch {faceHud.angles.pitch.toFixed(1)}° · roll{" "}
              {faceHud.angles.roll.toFixed(1)}° · blink {faceHud.blink.toFixed(2)} · mouth{" "}
              {faceHud.mouthOpen.toFixed(2)}
            </p>
          ) : null}
          <p className="settings__note">
            Face data is used only for head pose, blink, and mouth signals. GestuMotion never
            identifies people or infers emotions.
          </p>
        </section>

        <section className="settings__group" aria-label="Smoothing">
          <h2>Smoothing</h2>
          <ThresholdSlider
            label="Min cutoff"
            value={smoothingMinCutoff}
            min={0.4}
            max={4}
            step={0.05}
            unit="Hz"
            onChange={(value) => setSmoothing({ minCutoff: value })}
          />
          <ThresholdSlider
            label="Beta (speed response)"
            value={smoothingBeta}
            min={0}
            max={0.1}
            step={0.005}
            onChange={(value) => setSmoothing({ beta: value })}
          />
          <p className="settings__note">
            Lower min cutoff is smoother at rest. Higher beta reduces lag during fast movement.
            Changes apply live.
          </p>
        </section>

        <section className="settings__group" aria-label="Accessibility">
          <h2>Accessibility</h2>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Reduced motion</span>
              <small>Removes non-essential transitions. The system preference is honored automatically.</small>
            </div>
            <div className="settings__control">
              <label className="settings__switch">
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => setReducedMotion(e.target.checked)}
                />
                {reducedMotion ? "On" : "Off"}
              </label>
            </div>
          </div>
          <p className="settings__note">
            Every control is reachable with Tab, Enter, Space, arrow keys, and pointer input.
            Gestures are never the only way to use GestuMotion.
          </p>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Accessibility Mode</span>
              <small>
                Dwell activation, head navigation, enlarged targets, and reduced motion.{" "}
                {accessibilityMode ? `On · dwell ${dwellMs} ms` : "Off"}
              </small>
            </div>
            <div className="settings__control">
              <Button size="sm" onClick={() => setView("accessibility")}>
                Open Accessibility Mode
              </Button>
            </div>
          </div>
        </section>

        <section className="settings__group" aria-label="Privacy and local data">
          <h2>Privacy &amp; Local Data</h2>
          <p className="settings__note">
            Camera frames and landmarks never leave this device. Settings, gesture rules, mappings,
            and landmark-only recordings stay in this browser. Nothing is uploaded.
          </p>
          {persistenceNotice ? (
            <p className="settings__note" role="status">
              {persistenceNotice}
            </p>
          ) : null}
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Storage usage</span>
              <small>Shows rules, recordings, mappings, and browser storage used.</small>
            </div>
            <div className="settings__control settings__control--stack">
              <span className="gm-mono" role="status">
                {storageStats}
              </span>
              <Button size="sm" onClick={() => void refreshStorageStats()}>
                View Storage Usage
              </Button>
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Offline cache</span>
              <small>
                Stores the app shell, self-hosted models, and WASM in this browser so GestuMotion
                opens without a network. Camera frames and landmarks are never cached.
              </small>
            </div>
            <div className="settings__control settings__control--stack">
              <label className="settings__switch">
                <input
                  type="checkbox"
                  aria-label="Offline cache"
                  checked={offlineCache}
                  disabled={offlineCacheStatus === "enabling"}
                  onChange={(e) => setOfflineCache(e.target.checked)}
                />
                {offlineCache ? "On" : "Off"}
              </label>
              <span className="gm-mono" role="status">
                {offlineCacheMessage}
              </span>
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Export configuration</span>
              <small>Saves preferences, gesture rules, and mappings as a local JSON file.</small>
            </div>
            <div className="settings__control">
              <Button size="sm" onClick={() => void exportConfiguration()}>
                Export Configuration
              </Button>
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Import configuration</span>
              <small>Checks the JSON file and its mapping conflicts before saving.</small>
            </div>
            <div className="settings__control">
              <Button size="sm" onClick={() => fileInputRef.current?.click()}>
                Import Configuration
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="gm-visually-hidden"
                aria-label="Import configuration file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void importConfiguration(file);
                }}
              />
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Delete all local data</span>
              <small>
                Removes saved settings, gesture rules, landmark recordings, and mappings from this
                browser. This cannot be undone.
              </small>
            </div>
            <div className="settings__control">
              {confirmingDelete ? (
                <>
                  <Button size="sm" variant="danger" onClick={() => void deleteAllLocalData()}>
                    Confirm delete all
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmingDelete(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="danger" onClick={() => setConfirmingDelete(true)}>
                  Delete All Local Data
                </Button>
              )}
            </div>
          </div>
          {dataError ? (
            <p className="settings__note" role="alert">
              {dataError}
            </p>
          ) : null}
          {dataNote ? (
            <p className="settings__note" role="status">
              {dataNote}
            </p>
          ) : null}
        </section>

        <section className="settings__group" aria-label="System">
          <h2>System</h2>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Vision runtime</span>
              <small>Self-hosted WebAssembly model running in a Web Worker.</small>
            </div>
            <div className="settings__control gm-mono">
              {cameraLive ? `${delegate ?? "—"}${modelLoadMs !== null ? ` · ${Math.round(modelLoadMs)} ms` : ""}` : "Not loaded"}
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Face model</span>
              <small>Loads only while the Face modality is on. Closes after 30 s idle.</small>
            </div>
            <div className="settings__control gm-mono">{modalityStatusLabel("face")}</div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Pose model</span>
              <small>Lite model. Loads only while the Pose modality is on. Closes after 30 s idle.</small>
            </div>
            <div className="settings__control gm-mono">{modalityStatusLabel("pose")}</div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Adaptive quality</span>
              <small>
                Steps down capture size and Pose cadence when inference is slower than 65 ms.
              </small>
            </div>
            <div className="settings__control gm-mono" role="status">
              {qualityLevel}
            </div>
          </div>
          {qualityNotice ? (
            <p className="settings__note" role="status">
              {qualityNotice}
            </p>
          ) : null}
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Browser capabilities</span>
              <small>Used to select the worker delegate and rendering path.</small>
            </div>
            <div className="settings__control gm-mono">
              {runtime.capabilities.webgl2 ? "WebGL2" : "No WebGL2"} ·{" "}
              {runtime.capabilities.offscreenCanvas ? "OffscreenCanvas" : "No OffscreenCanvas"} ·{" "}
              {runtime.capabilities.secureContext ? "Secure" : "Insecure"} · {runtime.capabilities.tier}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

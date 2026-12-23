import { ThresholdSlider } from "../../components/ThresholdSlider";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";

/** Settings & Calibration: camera, smoothing, accessibility, system capability readout. */
export default function Settings() {
  const runtime = useRuntime();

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

  const setSelectedDevice = useUiStore((s) => s.setSelectedDevice);
  const setMirror = useUiStore((s) => s.setMirror);
  const setPreviewVisible = useUiStore((s) => s.setPreviewVisible);
  const setSkeletonVisible = useUiStore((s) => s.setSkeletonVisible);
  const setSmoothing = useUiStore((s) => s.setSmoothing);
  const setReducedMotion = useUiStore((s) => s.setReducedMotion);

  const cameraLive = cameraStatus === "live" || cameraStatus === "initializing" || cameraStatus === "requesting";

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
        </section>

        <section className="settings__group" aria-label="Privacy and local data">
          <h2>Privacy &amp; Local Data</h2>
          <p className="settings__note">
            Camera frames and landmarks never leave this device. This build keeps settings in
            memory only — nothing is uploaded and nothing is saved yet.
          </p>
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

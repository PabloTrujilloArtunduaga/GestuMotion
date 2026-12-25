import { useState } from "react";
import { DWELL_MAX_MS, DWELL_MIN_MS } from "../../accessibility/dwell";
import { ThresholdSlider } from "../../components/ThresholdSlider";
import { useUiStore } from "../../state/store";

const TARGETS = ["Target A", "Target B", "Target C", "Target D"] as const;

/**
 * Accessibility Mode: dwell, head navigation, enlarged targets and reduced motion.
 * Pointer, keyboard, head, and hand dwell activation live in AccessibilityLayer.
 */
export default function AccessibilityMode() {
  const accessibilityMode = useUiStore((s) => s.accessibilityMode);
  const dwellMs = useUiStore((s) => s.dwellMs);
  const headNavigation = useUiStore((s) => s.headNavigation);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const setAccessibilityMode = useUiStore((s) => s.setAccessibilityMode);
  const setDwellMs = useUiStore((s) => s.setDwellMs);
  const setHeadNavigation = useUiStore((s) => s.setHeadNavigation);
  const setReducedMotion = useUiStore((s) => s.setReducedMotion);

  const handsTracked = useUiStore((s) => s.handsTracked);
  const faceHud = useUiStore((s) => s.faceHud);
  const modalities = useUiStore((s) => s.modalities);
  const [lastActivated, setLastActivated] = useState<string | null>(null);

  const headStatus = faceHud?.detected
    ? faceHud.calibrated
      ? "Head tracking active and calibrated"
      : "Head detected — calibrate neutral pose in Settings"
    : modalities.face
      ? "Waiting for head data"
      : "Off — turn on Face in the Workspace inspector";

  return (
    <div className="view a11y-mode">
      <div className="a11y__inner">
        <header className="a11y__head">
          <p className="landing__eyebrow">Inclusive control</p>
          <h1 className="settings__title">Accessibility Mode</h1>
          <p className="settings__note">
            Gestures are never the only way to use GestuMotion. Accessibility Mode keeps every
            control reachable by keyboard, pointer, and touch. It also enlarges targets and adds
            optional dwell and head navigation.
          </p>
        </header>

        <section className="settings__group" aria-label="Accessibility mode settings">
          <h2>Accessibility mode</h2>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Accessibility Mode</span>
              <small>
                Enlarges controls to at least 44 px, strengthens focus rings, and turns on dwell
                activation for pointer and head navigation.
              </small>
            </div>
            <div className="settings__control">
              <label className="settings__switch">
                <input
                  type="checkbox"
                  checked={accessibilityMode}
                  onChange={(event) => setAccessibilityMode(event.target.checked)}
                />
                {accessibilityMode ? "On" : "Off"}
              </label>
            </div>
          </div>

          <ThresholdSlider
            label="Dwell delay"
            value={dwellMs}
            min={DWELL_MIN_MS}
            max={DWELL_MAX_MS}
            step={50}
            unit="ms"
            onChange={setDwellMs}
          />
          <p className="settings__note">
            Hold the pointer or head cursor on a target for this long to activate it. The ring
            fills linearly. You can set 200 ms to 2000 ms.
          </p>

          <div className="settings__row">
            <div className="settings__row-label">
              <span>Head navigation</span>
              <small>
                Moves a cursor with head turn or tilt and selects targets by dwell. If no head is
                visible, the index fingertip moves the cursor instead.
              </small>
            </div>
            <div className="settings__control">
              <label className="settings__switch">
                <input
                  type="checkbox"
                  checked={headNavigation}
                  disabled={!accessibilityMode}
                  onChange={(event) => setHeadNavigation(event.target.checked)}
                />
                {headNavigation ? "On" : "Off"}
              </label>
            </div>
          </div>
          {!accessibilityMode && headNavigation ? (
            <p className="settings__note">Turn on Accessibility Mode to use head navigation.</p>
          ) : null}

          <div className="settings__row">
            <div className="settings__row-label">
              <span>Reduced motion</span>
              <small>Removes non-essential transitions. The system preference is honored too.</small>
            </div>
            <div className="settings__control">
              <label className="settings__switch">
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(event) => setReducedMotion(event.target.checked)}
                />
                {reducedMotion ? "On" : "Off"}
              </label>
            </div>
          </div>
          {!accessibilityMode ? (
            <p className="settings__note" role="status">
              Accessibility Mode is off. Controls use the default size and dwell is off.
            </p>
          ) : (
            <p className="settings__note" role="status">
              Accessibility Mode is on. Dwell delay is {dwellMs} ms.
            </p>
          )}
        </section>

        <section className="settings__group" aria-label="Dwell practice board">
          <h2>Dwell practice board</h2>
          <p className="settings__note">
            {accessibilityMode
              ? `Hold the pointer or head cursor on a target for ${dwellMs} ms to activate it, or press Enter or Space with the keyboard.`
              : "Turn on Accessibility Mode to try dwell activation. Keyboard and pointer still work."}
          </p>
          <div className="a11y-board">
            {TARGETS.map((target) => (
              <button
                key={target}
                type="button"
                className="a11y-target"
                data-last={lastActivated === target ? "true" : undefined}
                onClick={() => setLastActivated(target)}
              >
                <span className="a11y-target__label">{target}</span>
                <span className="a11y-target__hint gm-mono">DWELL TARGET</span>
              </button>
            ))}
          </div>
          <p className="a11y-status gm-mono" role="status" aria-live="polite">
            {lastActivated ? `Last activated: ${lastActivated}` : "No target activated yet."}
          </p>
        </section>

        <section className="settings__group" aria-label="Navigation input status">
          <h2>Head &amp; hand input</h2>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Head tracking</span>
              <small>Head turn moves the cursor left or right. Head pitch moves it up or down.</small>
            </div>
            <div className="settings__control gm-mono" role="status">
              {headStatus}
            </div>
          </div>
          <div className="settings__row">
            <div className="settings__row-label">
              <span>Hand tracking</span>
              <small>Used as the cursor when no head data is available.</small>
            </div>
            <div className="settings__control gm-mono" role="status">
              {handsTracked > 0 ? `${handsTracked} hand(s) tracked` : "No hands tracked"}
            </div>
          </div>
          <p className="settings__note">
            Head and hand navigation need camera tracking and a calibrated neutral head pose. See
            Settings. Dwell also works with a mouse, pen, or touch. GestuMotion makes no medical
            claims and is not a replacement for a dedicated assistive device.
          </p>
        </section>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { EventLogList } from "../../components/EventLogList";
import type { EventLogFilter } from "../../components/EventLogList";
import { ScoreSparkline } from "../../components/ScoreSparkline";
import { FIXTURES } from "../../gesture/fixtures";
import { DEFAULT_GESTURE_CONFIG } from "../../gesture/stateMachine";
import { GESTURE_LABELS } from "../../gesture/types";
import type { GestureId } from "../../gesture/types";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";

const CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const TIPS = new Set([4, 8, 12, 16, 20]);
const FILTERS: EventLogFilter[] = ["all", "gesture", "tracking", "system"];

function labelFor(gestureId: string): string {
  return GESTURE_LABELS[gestureId as GestureId] ?? gestureId;
}

/** Developer Playground: live landmarks, hysteresis sparkline, state table, fixture playback, and event log. */
export default function Developer() {
  const runtime = useRuntime();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const handHud = useUiStore((s) => s.handHud);
  const gestureHistory = useUiStore((s) => s.gestureHistory);
  const eventLog = useUiStore((s) => s.eventLog);
  const delegate = useUiStore((s) => s.delegate);
  const modelLoadMs = useUiStore((s) => s.modelLoadMs);
  const droppedFrames = useUiStore((s) => s.droppedFrames);
  const clearEventLog = useUiStore((s) => s.clearEventLog);

  const [filter, setFilter] = useState<EventLogFilter>("all");
  const [paused, setPaused] = useState(false);
  const [frozenLog, setFrozenLog] = useState(() => useUiStore.getState().eventLog);
  const [fixtureName, setFixtureName] = useState(FIXTURES[0]?.name ?? "");
  const [playingFixture, setPlayingFixture] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const draw = () => {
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
      ctx.fillStyle = "#111214";
      ctx.fillRect(0, 0, width, height);

      // Reference grid hairlines
      ctx.strokeStyle = "rgba(44, 48, 56, 0.6)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo((width / 4) * i, 0);
        ctx.lineTo((width / 4) * i, height);
        ctx.moveTo(0, (height / 4) * i);
        ctx.lineTo(width, (height / 4) * i);
        ctx.stroke();
      }

      const buffer = runtime.buffer;
      const mirror = useUiStore.getState().mirror;
      const hands = buffer.hands;

      if (hands.length === 0) {
        ctx.fillStyle = "#747c8a";
        ctx.font = '12px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Awaiting hand landmarks", width / 2, height / 2);
        ctx.textAlign = "start";
        return;
      }

      const toPx = (p: { x: number; y: number }): [number, number] => [
        (mirror ? 1 - p.x : p.x) * width,
        p.y * height,
      ];

      for (const hand of hands) {
        ctx.strokeStyle = "rgba(47, 168, 155, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.lineCap = "round";
        for (const [a, b] of CONNECTIONS) {
          const pa = hand.landmarks[a];
          const pb = hand.landmarks[b];
          if (!pa || !pb) continue;
          const [ax, ay] = toPx(pa);
          const [bx, by] = toPx(pb);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        for (let i = 0; i < hand.landmarks.length; i += 1) {
          const [px, py] = toPx(hand.landmarks[i]);
          ctx.beginPath();
          ctx.arc(px, py, TIPS.has(i) ? 3 : 2, 0, Math.PI * 2);
          ctx.fillStyle = i === 0 ? "#edeff2" : TIPS.has(i) ? "#e85d3f" : "#2fa89b";
          ctx.fill();
        }
      }

      ctx.fillStyle = "#747c8a";
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(`frame ${buffer.timestamp.toFixed(1)} ms · ${hands.length} hand(s)`, 10, 16);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [runtime]);

  const togglePause = () => {
    if (!paused) setFrozenLog(useUiStore.getState().eventLog);
    setPaused(!paused);
  };

  const playFixture = () => {
    if (!fixtureName) return;
    setPlayingFixture(true);
    void runtime.playFixture(fixtureName).finally(() => setPlayingFixture(false));
  };

  const stopFixture = () => {
    runtime.stopFixture();
  };

  const visibleLog = paused ? frozenLog : eventLog;

  return (
    <div className="view developer">
      <section className="dev-pane" aria-label="Live landmarks">
        <div className="dev-pane__head">
          <span className="dev-pane__title">Landmarks</span>
          <div className="dev-fixture">
            <select
              className="dev-select"
              aria-label="Synthetic fixture"
              value={fixtureName}
              disabled={playingFixture}
              onChange={(event) => setFixtureName(event.target.value)}
            >
              {FIXTURES.map((fixture) => (
                <option key={fixture.name} value={fixture.name}>
                  {fixture.name}
                </option>
              ))}
            </select>
            {playingFixture ? (
              <button type="button" className="dev-chip" onClick={stopFixture}>
                stop
              </button>
            ) : (
              <button type="button" className="dev-chip" onClick={playFixture}>
                play
              </button>
            )}
          </div>
        </div>
        <div className="dev-canvas-wrap">
          <canvas ref={canvasRef} aria-label="Live landmark canvas" />
        </div>
        <div className="dev-pane__body">
          <p className="dev-empty gm-mono">
            Model {delegate ?? "—"}
            {modelLoadMs !== null ? ` · load ${Math.round(modelLoadMs)} ms` : ""} · dropped {droppedFrames}
          </p>
          <p className="dev-empty" style={{ paddingTop: 0 }}>
            Fixture playback feeds synthetic landmarks through the same engine without a camera.
          </p>
        </div>
      </section>

      <section className="dev-pane" aria-label="Hysteresis state">
        <div className="dev-pane__head">
          <span className="dev-pane__title">Hysteresis State</span>
          <span className="gm-mono" style={{ color: "var(--gm-ink-muted)" }}>
            ≤ 10 Hz
          </span>
        </div>
        <div className="dev-pane__body">
          <ScoreSparkline
            points={gestureHistory}
            enter={DEFAULT_GESTURE_CONFIG.enter}
            exit={DEFAULT_GESTURE_CONFIG.exit}
          />
          {handHud.length === 0 ? (
            <p className="dev-empty">
              No hands tracked. Enable the camera on the Workspace view or play a fixture to inspect
              live scores.
            </p>
          ) : (
            <>
              <table className="dev-table">
                <thead>
                  <tr>
                    <th scope="col">Hand</th>
                    <th scope="col">State</th>
                    <th scope="col">Gesture</th>
                    <th scope="col">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {handHud.map((hand) => (
                    <tr key={hand.handedness}>
                      <td>{hand.handedness}</td>
                      <td>
                        <span className={`dev-state dev-state--${hand.state}`}>{hand.state}</span>
                      </td>
                      <td>{hand.gestureId ? labelFor(hand.gestureId) : "—"}</td>
                      <td>{hand.score.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {handHud.map((hand) => {
                const rows = Object.entries(hand.scores)
                  .filter(([, score]) => score > 0.02)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 8);
                return (
                  <div
                    key={`scores-${hand.handedness}`}
                    className="dev-scores"
                    aria-label={`${hand.handedness} gesture scores`}
                  >
                    {rows.length === 0 ? (
                      <p className="dev-empty gm-mono" style={{ padding: 0 }}>
                        {hand.handedness} · no significant scores
                      </p>
                    ) : (
                      rows.map(([poseId, score]) => {
                        const highlight = hand.gestureId === poseId && hand.state === "active";
                        return (
                          <div className="dev-score-row" key={poseId}>
                            <span title={labelFor(poseId)}>{poseId}</span>
                            <div className="dev-score-row__bar">
                              <div
                                className={`dev-score-row__fill${highlight ? " dev-score-row__fill--active" : ""}`}
                                style={{ width: `${Math.max(0, Math.min(1, score)) * 100}%` }}
                              />
                            </div>
                            <span style={{ textAlign: "right" }}>{score.toFixed(2)}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                );
              })}
            </>
          )}
          <hr className="gm-hairline" style={{ margin: "var(--gm-s4) 0" }} />
          <p className="dev-empty gm-mono" style={{ padding: 0 }}>
            enter 0.65 · exit 0.45 · margin 0.08 · debounce 70 ms · cooldown 150 ms
          </p>
        </div>
      </section>

      <section className="dev-pane" aria-label="Interaction event log">
        <div className="dev-pane__head">
          <span className="dev-pane__title">Event Log</span>
          <div className="event-log__filters">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className="dev-chip"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
            <button type="button" className="dev-chip" aria-pressed={paused} onClick={togglePause}>
              {paused ? "resume" : "pause"}
            </button>
            <button
              type="button"
              className="dev-chip"
              disabled={paused}
              onClick={() => {
                clearEventLog();
                setFrozenLog([]);
              }}
            >
              clear
            </button>
          </div>
        </div>
        <div className="dev-pane__body">
          <EventLogList events={visibleLog} filter={filter} paused={paused} />
        </div>
      </section>
    </div>
  );
}

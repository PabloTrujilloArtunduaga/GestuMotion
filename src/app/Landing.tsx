import { Button } from "../components/Button";
import { useUiStore } from "../state/store";

const HAND_POINTS: Array<[number, number]> = [
  [110, 270], // 0 wrist
  [78, 235], [58, 205], [46, 180], [40, 155], // thumb
  [95, 185], [88, 140], [85, 110], [84, 86], // index
  [115, 175], [117, 125], [118, 92], [119, 66], // middle
  [137, 180], [145, 132], [150, 100], [154, 78], // ring
  [157, 196], [170, 158], [178, 132], [184, 112], // pinky
];

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const TIPS = new Set([4, 8, 12, 16, 20]);

export function Landing() {
  const setView = useUiStore((s) => s.setView);
  const setNoCameraMode = useUiStore((s) => s.setNoCameraMode);

  const launch = (withoutCamera: boolean) => {
    setNoCameraMode(withoutCamera);
    setView("workspace");
  };

  return (
    <div className="landing">
      <header className="landing__bar">
        <span className="topbar__brand">
          <span className="topbar__mark" aria-hidden="true" />
          <span>GESTUMOTION</span>
        </span>
        <span className="topbar__spacer" />
        <Button variant="ghost" size="sm" onClick={() => setView("gallery")}>
          Experiences
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setView("workspace")}>
          Launch
        </Button>
      </header>

      <main id="main-content" className="landing__main" tabIndex={-1}>
        <section>
          <p className="landing__eyebrow">Local-first gesture interaction</p>
          <h1 className="landing__title">
            Move Naturally.
            <br />
            Interact Digitally.
          </h1>
          <p className="landing__subtitle">
            GestuMotion turns your webcam into a precise input instrument. Hand movement becomes
            stable digital commands, with every frame processed inside your browser.
          </p>
          <div className="landing__actions">
            <Button variant="primary" size="lg" onClick={() => launch(false)}>
              Launch Workspace
            </Button>
            <Button size="lg" onClick={() => launch(true)}>
              Explore No-Camera Mode
            </Button>
          </div>
          <div className="landing__principles">
            <div>
              <span>01</span>Local Inference
            </div>
            <div>
              <span>02</span>Modular Engine
            </div>
            <div>
              <span>03</span>Keyboard Parity
            </div>
          </div>
        </section>

        <figure className="landing__schematic" aria-label="Optical vector schematic of hand landmarks">
          <div className="landing__schematic-head">
            <span>LIVE OPTICAL VECTOR SCHEMATIC</span>
            <span>NO CAMERA PROMPT</span>
          </div>
          <svg viewBox="0 0 240 320" role="img" aria-hidden="true">
            <path d="M16 46 V16 H46 M194 16 H224 V46 M224 274 V304 H194 M46 304 H16 V274" fill="none" stroke="#2c3038" strokeWidth="1" />
            <circle cx="120" cy="160" r="52" fill="none" stroke="#2c3038" strokeWidth="1" strokeDasharray="2 6" />
            <path d="M120 140 V180 M100 160 H140" stroke="#434956" strokeWidth="1" />
            {HAND_CONNECTIONS.map(([a, b]) => (
              <line
                key={`${a}-${b}`}
                x1={HAND_POINTS[a][0]}
                y1={HAND_POINTS[a][1]}
                x2={HAND_POINTS[b][0]}
                y2={HAND_POINTS[b][1]}
                stroke="#2fa89b"
                strokeOpacity="0.8"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            ))}
            {HAND_POINTS.map(([x, y], index) => (
              <circle
                key={index}
                cx={x}
                cy={y}
                r={TIPS.has(index) ? 3.2 : 2.2}
                fill={index === 0 ? "#edeff2" : TIPS.has(index) ? "#e85d3f" : "#2fa89b"}
              />
            ))}
            <text x="20" y="22" fill="#747c8a" fontSize="9" fontFamily="JetBrains Mono, monospace">
              21 LANDMARKS
            </text>
            <text x="164" y="316" fill="#747c8a" fontSize="9" fontFamily="JetBrains Mono, monospace">
              LOCAL ONLY
            </text>
          </svg>
          <figcaption className="landing__schematic-head">
            <span>ORIGIN + SCALE INVARIANT</span>
            <span>30–60 HZ</span>
          </figcaption>
        </figure>
      </main>
    </div>
  );
}

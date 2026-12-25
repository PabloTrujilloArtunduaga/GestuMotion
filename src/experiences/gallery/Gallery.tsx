import { ExperienceRegistry } from "../registry";
import type { ExperienceDefinition } from "../types";
import { useUiStore } from "../../state/store";
import type { ViewId } from "../../state/store";

function modalityLabel(modality: string): string {
  if (modality === "hand") return "Hand";
  if (modality === "face") return "Face";
  if (modality === "pose") return "Body";
  return modality;
}

const CATEGORY_LABEL: Record<ExperienceDefinition["category"], string> = {
  core: "Core",
  creative: "Creative",
  spatial: "Spatial",
  accessibility: "Accessibility",
  diagnostics: "Diagnostics",
  experimental: "Experimental",
};

/** Experience Gallery: lists the typed ExperienceRegistry with lazy-loaded modules. */
export default function Gallery() {
  const setView = useUiStore((s) => s.setView);
  const experiences = ExperienceRegistry.list().filter((item) => item.category !== "diagnostics");

  return (
    <div className="view gallery">
      <div className="gallery__inner">
        <header className="gallery__head">
          <p className="landing__eyebrow">Experience gallery</p>
          <h1 className="gallery__title">Choose an instrument</h1>
          <p className="gallery__copy">
            Each experience loads on demand. Camera tracking is optional: every module has a pointer
            or keyboard mode, and all processing stays on this device.
          </p>
        </header>

        <ul className="gallery__list">
          {experiences.map((item) => (
            <li key={item.id} className="gallery__item">
              <div className="gallery__item-main">
                <div className="gallery__item-meta gm-mono">
                  <span>{CATEGORY_LABEL[item.category]}</span>
                  {item.requiredModalities.map((modality) => (
                    <span key={modality} className="gallery__tag">
                      {modalityLabel(modality)}
                    </span>
                  ))}
                  {!item.requiresCamera ? <span className="gallery__tag">Keyboard parity</span> : null}
                  {item.requiresWebGL ? <span className="gallery__tag">WebGL2</span> : null}
                </div>
                <h2 className="gallery__item-title">{item.title}</h2>
                <p className="gallery__item-subtitle">{item.subtitle}</p>
              </div>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => setView(item.id as ViewId)}
              >
                Open {item.title}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

import type { ReactNode } from "react";
import { useId } from "react";

export interface StageOverlayProps {
  kind: "onboarding" | "loading" | "no_camera" | "error";
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  list?: string[];
  actions?: ReactNode;
  loading?: boolean;
}

/** Calm inline overlay inside the stage area. Never a blocking modal. */
export function StageOverlay({ kind, eyebrow, title, children, list, actions, loading }: StageOverlayProps) {
  const titleId = useId();
  return (
    <div className="stage-overlay">
      <section
        className="stage-overlay__panel"
        role={kind === "error" ? "alert" : "group"}
        aria-labelledby={titleId}
        aria-busy={loading || undefined}
      >
        {eyebrow ? (
          <div className="stage-overlay__eyebrow" data-kind={kind}>
            {eyebrow}
          </div>
        ) : null}
        <h2 className="stage-overlay__title" id={titleId}>
          {title}
        </h2>
        {children ? <div className="stage-overlay__copy">{children}</div> : null}
        {list && list.length > 0 ? (
          <ul className="stage-overlay__list">
            {list.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        {loading ? <div className="stage-overlay__progress" aria-hidden="true" /> : null}
        {actions ? <div className="stage-overlay__actions">{actions}</div> : null}
      </section>
    </div>
  );
}

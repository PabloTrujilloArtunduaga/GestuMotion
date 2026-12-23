import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

interface ExperienceErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ExperienceErrorBoundaryState {
  error: Error | null;
}

/** Isolates one experience (e.g. WebGL context loss) so the shell stays usable. */
export class ExperienceErrorBoundary extends Component<ExperienceErrorBoundaryProps, ExperienceErrorBoundaryState> {
  state: ExperienceErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ExperienceErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Experience error", error, info);
  }

  private reset = (): void => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="stage">
          <div className="stage-overlay">
            <div className="stage-overlay__panel" role="alert">
              <div className="stage-overlay__eyebrow" data-kind="error">
                EXPERIENCE ERROR
              </div>
              <h2 className="stage-overlay__title">This experience stopped</h2>
              <p className="stage-overlay__copy">
                The rest of GestuMotion is still available. Try loading the module again.
              </p>
              <div className="stage-overlay__actions">
                <button type="button" className="btn btn--primary" onClick={this.reset}>
                  Retry
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

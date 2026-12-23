import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("GestuMotion shell error", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="error-fallback">
          <div className="error-fallback__panel" role="alert">
            <div className="stage-overlay__eyebrow" data-kind="error">
              SHELL ERROR
            </div>
            <h1 className="stage-overlay__title">GestuMotion hit an unexpected error</h1>
            <p className="stage-overlay__copy">
              Your camera was not recorded. Reload the page to start a fresh local session.
            </p>
            <div>
              <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
                Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

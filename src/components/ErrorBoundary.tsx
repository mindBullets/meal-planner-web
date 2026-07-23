import { Component, type ErrorInfo, type ReactNode } from "react";
import { captureError } from "../lib/monitoring";

interface State {
  error: Error | null;
}

/** Catches render-time errors anywhere below so one bad screen doesn't blank
 *  the whole app — shows a friendly reset instead. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled UI error:", error, info.componentStack);
    captureError(error, { componentStack: info.componentStack });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="center">
          <div className="card">
            <h1>Something went wrong</h1>
            <p className="muted">
              {this.state.error.message || "An unexpected error occurred."}
            </p>
            <button
              className="btn"
              onClick={() => {
                this.setState({ error: null });
                globalThis.location.assign("/");
              }}
            >
              Reload the app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

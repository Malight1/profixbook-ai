import { Component, type ReactNode } from "react";
import { Warning } from "@phosphor-icons/react";

/** Keeps the rest of the app usable if one page fails to draw. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false }); }
  componentDidCatch(err: unknown) { console.error(err); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="card" style={{ textAlign: "center", padding: 40 }}>
        <span className="ico bad" style={{ margin: "0 auto 12px", width: 44, height: 44 }}><Warning size={22} /></span>
        <h2>This page could not load</h2>
        <p className="small muted" style={{ margin: "6px 0 16px" }}>Your records are safe. Try again, or go back to the dashboard.</p>
        <button className="btn primary" onClick={() => this.setState({ failed: false })}>Try again</button>
      </div>
    );
  }
}

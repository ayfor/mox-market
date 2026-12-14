// The recommendation panel's actions row (S7.1d4; F7 §UI, F6 §UI): after
// the Disagree line and before the disclaimer, on every computed result.
// Server-safe, no hooks. Each action is a `.mm-rec-action` wrapper (no box
// of its own) holding its button, a `.mm-rec-action-status` region and any
// `.mm-rec-action-panel`; the row orders every button first, then every
// status, then every panel on its own line (S7.1d18). So S6.1 adds "Add to
// list" as a second child under the same three classes with no
// restructuring, and a confirmation or a field never moves another button.
import type { ReactNode } from "react";
import "./share-action.css";

export function ResultActions({ children }: { readonly children: ReactNode }) {
  return <div className="mm-rec-actions">{children}</div>;
}

// The recommendation panel's actions row (S7.1d4; F7 §UI, F6 §UI): after
// the Disagree line and before the disclaimer, on every computed result.
// Server-safe, no hooks. Each action owns its button, its status region and
// any field, and the row wraps, so S6.1 adds "Add to list" as a second
// child with no restructuring.
import type { ReactNode } from "react";
import "./share-action.css";

export function ResultActions({ children }: { readonly children: ReactNode }) {
  return <div className="mm-rec-actions">{children}</div>;
}

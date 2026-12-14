"use client";

// The List tab's count (S6.1d11; F6 §UI; AC-2, C4.14). Unknown on the
// server, so the server render and the first client render hold an empty
// slot; the stored count fills it after hydration, with no hydration
// warning. An empty list keeps the slot empty (Deviation 4). The slot is a
// fixed 3ch box with tabular numerals (nav-bar.css), so a number appearing
// moves no tab.
import { useListSnapshot } from "@/lib/list/use-list";

export function ListCount() {
  const { hydrated, entries } = useListSnapshot();
  const count = hydrated && entries.length > 0 ? String(entries.length) : "";
  return <span className="mm-nav-count">{count}</span>;
}

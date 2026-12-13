// The price history graph's strings (S2.8, Deviation 1): its heading, the
// too-little-history state, the text alternative and the month names of its
// date labels. No ruled wording exists for any of them, so each is plain
// descriptive wording for Josh to rule on; S1.3's copy checks cover this
// module like every module under src/lib/copy. The asking label reuses
// FORM_LABELS.price and a failed read UI_COPY.historyUnavailable (S2.8d9).
// String literals only.

export const PRICE_GRAPH_COPY = Object.freeze({
  heading: "Price history",
  empty: "Not enough price history to graph.",
  summary:
    "Price history, {start} to {end}: low {low}, high {high}, latest {latest}. Your price {asking}.",
} as const);

/** Short month names for the graph's dates, "Sep 10" (S2.8). */
export const MONTH_LABELS = Object.freeze([
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const);

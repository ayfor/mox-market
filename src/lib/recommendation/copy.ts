// F1's Locked copy table (S1.3, AC-1; S1.2d9): every reason template, clause
// and notice the engine or the result page shows, as frozen literals. The one
// source: reason.ts assembles every reason from these, and copy.test.ts pins
// each string to F1's table. Changing a string needs a plan-doc deviation and
// Josh's ruling (AGENTS.md Thresholds and copy). F2's UI strings live in the
// sibling ui-copy.ts; the legal strings and the source label in
// src/lib/copy/legal.ts. The forbidden-phrase lint (forbidden-phrases.ts)
// runs over all three. This module imports nothing.

export const REASON_COPY = Object.freeze({
  /** The insufficient_data sentence, verbatim (U+2014 em dash, straight apostrophe). */
  insufficientData:
    "We don't have enough pricing data on this printing to give a recommendation — try a different printing.",
  /** Fair when X is 0. */
  atMarket: "At market price",
  /** Fair when |deltaBp| ≤ Math.round(bandPct × 100) (C1.41 = A). */
  within: "Within {X}% of market",
  /** Buy, and fair below the band. X is at most 99 (S1.2 D8). */
  below: "{X}% below market",
  /** Wait, and fair above the band. */
  above: "{X}% above market",
  /** The thin-data caveat, whenever confidence is low; n = snapshotCount30d. */
  thinData: "only {n} price snapshots",
  /**
   * F3 caveat (C1.12 = A), Tier 2 only, d = the newest history row's age in
   * UTC days (S3.2d4); called from reason.ts (S3.2d5).
   */
  stale: "latest price data is {d} days old",
  /**
   * F3 trend clause, Tier 2 only, direction "rising" or "falling" and
   * X = Math.round(|slope30dPct × windowDays|); called from reason.ts (S3.1d7).
   */
  trend: "30-day trend is {direction} {X}%",
  /**
   * F3 caveat, Tier 2 only, X = Math.round(volatility30d × 100); called from
   * reason.ts (S3.2d5).
   */
  volatility: "price has been volatile (±{X}%)",
} as const);

/**
 * Shown when signals.fallbackNotice is true; finish takes the requested
 * finish's FINISH_LABELS entry, so "Foil" (S1.3d5).
 */
export const FALLBACK_NOTICE =
  "This printing has no {finish} price — showing Normal pricing.";

/**
 * F3 shock notice (S3.4, Josh 2026-12-16), signedX like "+12" or "−12"
 * (U+2212), n = signals.shockAnnotation.spanDays; filled by
 * src/lib/evaluation/shock-tooltip.ts for the result page's line (S3.3).
 */
export const SHOCK_NOTICE = "Price moved {signedX}% over {n} days.";

/** Joins the primary clause and the caveat. */
export const CLAUSE_SEPARATOR = "; ";

/** Ends every reason. */
export const SENTENCE_END = ".";

/** The `{name}` placeholders of a template literal type, as a union. */
export type Placeholders<T extends string> =
  T extends `${string}{${infer Key}}${infer Rest}`
    ? Key | Placeholders<Rest>
    : never;

/**
 * The values a template needs: exactly its placeholders when the template is
 * a literal type (a missing or misspelt key fails the build, S1.3d7), or any
 * record when it is only known as a string.
 */
export type TemplateValues<T extends string> = string extends T
  ? Readonly<Record<string, string | number>>
  : Readonly<Record<Placeholders<T>, string | number>>;

/**
 * The text a value fills a placeholder with, or null when it would print
 * badly: a finite number, or a string with visible text (trimmed). undefined,
 * null, a blank string, NaN, Infinity and every other type are unfillable
 * (ADV-8).
 */
function fillText(value: unknown): string | null {
  if (typeof value === "number")
    return Number.isFinite(value) ? `${value}` : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text === "" ? null : text;
}

/**
 * Replaces each `{key}` placeholder with its value. A key missing at run time,
 * or a value that would print badly (see fillText), leaves its placeholder in
 * place rather than throwing, so a render never fails on copy and never shows
 * "undefined", "null" or "NaN" (S1.3d7, ADV-8).
 */
export function fillTemplate<T extends string>(
  template: T,
  values: TemplateValues<T>,
): string {
  const lookup = values as Readonly<Record<string, unknown>>;
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(lookup, key)) return placeholder;
    return fillText(lookup[key]) ?? placeholder;
  });
}

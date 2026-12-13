// Operational limits for F5's recommendation log (S5.1d5; C1.15 = A, C1.62,
// C1.65 = A). Not verdict tunables: none is in RECOMMENDATION_PARAMS, so none
// moves PARAMS_VERSION, and changing one is a one-line const change. Imports
// nothing.

/**
 * The daily breaker: at this many recommendation_log rows in the rolling
 * last 24 hours, logRecommendation writes nothing (C1.15 = A, a count(*) on
 * created_at, no counter table). 5,000 rows is about 2 MB a day; the value
 * awaits Josh's ruling (S5.1 Deviation 2).
 */
export const LOG_DAILY_CAP = 5_000;

/**
 * The most a log write may hold the Server Action (C1.62, C1.65 = A): one
 * budget covers the breaker's count and the insert (S5.1 Deviation 4). Past
 * it, the pending write is handed to after() and the action answers
 * { rowId: null }.
 */
export const LOG_WRITE_BUDGET_MS = 300;

/**
 * The disagree breaker (S5.2d8; C1.15 = A): at this many rows with
 * disagreed_at in the rolling last 24 hours, disagreeRecommendation writes
 * nothing and still answers ok (S5.2 Deviation 2). A fifth of
 * LOG_DAILY_CAP; ruled by Josh on 2026-12-13, "cap 1000" (S5.2 Deviation 3).
 */
export const DISAGREE_DAILY_CAP = 1_000;

/** Disagrees per anonymous session per rolling hour (F5, AC-4; S5.2 Deviation 8). */
export const DISAGREE_HOURLY_LIMIT = 5;

/** The most session keys one instance's bucket holds; the least recently used goes first (S5.2d7). */
export const DISAGREE_BUCKET_MAX_KEYS = 10_000;

/**
 * The most a disagree may hold its Server Action (S5.2 Deviation 4): one
 * budget covers the lookup and the transaction. Past it, the pending chain is
 * handed to after() and the action answers ok.
 */
export const DISAGREE_WRITE_BUDGET_MS = 300;

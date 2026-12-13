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

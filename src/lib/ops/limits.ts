// Operational limits for F5's recommendation log (S5.1d5; C1.15 = A, C1.62,
// C1.65 = A). Not verdict tunables: none is in RECOMMENDATION_PARAMS, so none
// moves PARAMS_VERSION, and changing one is a one-line const change. Imports
// nothing.
//
// Scope: the two daily caps are counted in the database, so they hold across
// every instance. Every other limit here is held in memory, per serverless
// instance, and resets on a cold start; none of them is global.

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
 * disagreed_at in the rolling last 24 hours, the disagree route writes
 * nothing and still answers ok (S5.2 Deviation 2). A fifth of
 * LOG_DAILY_CAP; ruled by Josh on 2026-12-13, "cap 1000" (S5.2 Deviation 3).
 */
export const DISAGREE_DAILY_CAP = 1_000;

/** Disagrees per anonymous session per rolling hour, per instance (F5, AC-4; S5.2 Deviation 8). */
export const DISAGREE_HOURLY_LIMIT = 5;

/** The most session keys one instance's bucket holds; the least recently used goes first (S5.2d7). Per instance. */
export const DISAGREE_BUCKET_MAX_KEYS = 10_000;

/**
 * The most a disagree may hold the disagree route's response (S5.2
 * Deviation 4): one budget covers the lookup and the transaction. Past it,
 * the pending chain is handed to after() and the route answers ok.
 */
export const DISAGREE_WRITE_BUDGET_MS = 300;

/**
 * Once a disagree finds DISAGREE_DAILY_CAP reached, this instance answers
 * every disagree as capped (ok, nothing written) for this long without any
 * query: no lookup, no token, no advisory lock, no count (PR #34 security
 * review, finding 1). Per instance, in memory, reset on a cold start. The
 * next disagree after it runs the transaction and re-trips if still capped.
 */
export const DISAGREE_BREAKER_TRIP_MS = 60_000;

/**
 * Disagrees one instance accepts per rolling DISAGREE_COOKIELESS_WINDOW_MS
 * from requests without a valid mm_session cookie (PR #34 security review,
 * finding 2). A legitimate cookieless request is only a session's first
 * disagree, so 30 a minute is far above real traffic. Past it the route
 * answers rate_limited before any query and stores nothing for the request.
 * Per instance, in memory, reset on a cold start. The cookie is not signed,
 * so a client that invents a well-formed UUID is not cookieless (Deviation 5).
 */
export const DISAGREE_COOKIELESS_LIMIT = 30;

/** The cookieless budget's rolling window: one minute. */
export const DISAGREE_COOKIELESS_WINDOW_MS = 60_000;

// --- F12's MCP server (S12.1d5; Design F12 D5) -----------------------------
// Per instance, in memory, reset on a cold start, like every limit above but
// the two daily caps. One bucket serves every caller, so one client can spend
// it for all (review SEC-1). A per-IP Vercel Firewall rate rule on /api/mcp
// is proposed, not configured: it is a merge gate for Josh before
// MCP_ENABLED is set. These keep one instance from being driven harder than
// the site.

/**
 * MCP tool calls one instance accepts per rolling MCP_CALL_WINDOW_MS, across
 * every caller (AC-10). Past it a tool answers its rate-limited error result
 * before any Scryfall call or database read.
 */
export const MCP_CALLS_PER_MINUTE = 30;

/** The MCP call budget's rolling window: one minute. */
export const MCP_CALL_WINDOW_MS = 60_000;

/**
 * The largest request body /api/mcp reads, 64 KiB (S12.1 Deviation 6). A
 * larger one is answered 413 before the MCP library sees it, since the
 * library pre-parses bodies without a bound.
 */
export const MCP_MAX_BODY_BYTES = 65_536;

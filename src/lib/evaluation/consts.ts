// F2's UI and ops constants (S2.1d4). None is a RECOMMENDATION_PARAMS value
// (F2: "UI consts module, not RECOMMENDATION_PARAMS"), so none moves
// PARAMS_VERSION. Imports nothing, so client and server modules share it.

/** The history line's stale flag shows past this many hours (C1.31). */
export const STALENESS_FLAG_HOURS = 36;

/** The global banner shows when the newest successful sync is older (C1.31). */
export const STALE_BANNER_HOURS = 48;

/** Each history or freshness read is raced to this budget (C1.32). */
export const HISTORY_TIMEOUT_MS = 500;

/**
 * The budget instead while the reader is cold, before any of its queries has
 * answered on this instance (S0.1d15). A cold first read also pays the lazy
 * client import and a new verified-TLS connection, which can exceed
 * HISTORY_TIMEOUT_MS. It equals the history pool's connectionTimeoutMillis
 * (S0.1d21), the longest the pool itself waits on a connect. The race's
 * timer starts first (before the client import), so the race still fires
 * a little before the pool's own connect error, and a dead database is
 * logged as HistoryTimeoutError. A dead database that never answers keeps
 * the reader cold, so every page waits this long while it is down.
 */
export const HISTORY_COLD_TIMEOUT_MS = 3_000;

/** The card path segment's limit in code points (F2 pre-Scryfall guard, C1.52). */
export const CARD_PARAM_MAX_CHARS = 141;

/** Autocomplete needs this many trimmed characters (C1.30). */
export const AUTOCOMPLETE_MIN_CHARS = 2;

/** The combobox waits this long after the last keystroke (C1.30). */
export const AUTOCOMPLETE_DEBOUNCE_MS = 150;

/** The autocomplete route's CDN cache lifetime, one day (C1.30). */
export const AUTOCOMPLETE_CACHE_SECONDS = 86_400;

/**
 * The printings route's CDN cache lifetime, one hour: shorter than
 * autocomplete's, since a new set adds printings on its release day.
 */
export const PRINTINGS_CACHE_SECONDS = 3_600;

/**
 * The printings route is refused (502) when the throttle queue is deeper
 * than this, as autocomplete is, so the Set picker's side traffic never
 * crowds out result-page lookups (PS-1).
 */
export const PRINTINGS_MAX_QUEUE_MS = 1_000;

/**
 * F12's MCP tools are refused (an upstream error result) when the throttle
 * queue is deeper than this, as the printings route is, so tool traffic
 * never crowds out result-page lookups (S12.1d6, AC-9).
 */
export const MCP_MAX_QUEUE_MS = 1_000;

/** The Set picker waits this long after a pick or blur before it fetches. */
export const PRINTINGS_LOOKUP_DEBOUNCE_MS = 150;

/** Each Scryfall request aborts after this long, queue wait included (S2.1d21, ADV-1). */
export const SCRYFALL_TIMEOUT_MS = 8_000;

/**
 * A Scryfall request is refused at once when its throttle slot is further
 * away than this, leaving at least half of SCRYFALL_TIMEOUT_MS for the fetch
 * (ADV-1).
 */
export const SCRYFALL_MAX_QUEUE_MS = 4_000;

/**
 * Autocomplete is refused (the route answers 502) when the throttle queue is
 * deeper than this, so a flood of suggestions never crowds out result-page
 * lookups (ADV-1).
 */
export const AUTOCOMPLETE_MAX_QUEUE_MS = 1_000;

/** getAllPrintings stops with an error past this many pages (S2.1d7). */
export const MAX_PRINT_PAGES = 20;

/**
 * The Scryfall named lookup's cross-request cache lifetime, one hour
 * (S7.1d11; F7 §Functionality, C4.09): a link unfurl by Discord, Slack and
 * iMessage together costs at most one named lookup per card name per hour.
 * Only identity fields are cached; prices are stripped (S7.1d12).
 */
export const NAMED_LOOKUP_REVALIDATE_SECONDS = 3_600;

// F6's list constants (S6.1d18; F6 §Store). Display and storage limits,
// not recommendation tunables: none is in RECOMMENDATION_PARAMS, so none
// moves PARAMS_VERSION. Imports nothing, so client and server modules share
// it.

/** The one localStorage key the list lives under. */
export const LIST_STORAGE_KEY = "mox-list-v1";

/** The stored object's version: `{ version: 1, entries }`. */
export const LIST_VERSION = 1;

/** At most this many entries (S6.1d5): it bounds the page, not storage. */
export const LIST_CAP = 100;

/** A row is stale this many hours after its evaluation (C4 ruling 11 = B). */
export const LIST_STALE_HOURS = 24;

/** The /list heading's id: the focus target of last resort (S6.1d15). */
export const LIST_HEADING_ID = "mm-list-heading";

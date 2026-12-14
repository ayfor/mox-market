// F6's ruled strings that S6.1 renders (S6.1d17; C4 ruling 9). Josh
// approved this wording on 2026-12-13 ("wording approved"); a change needs
// his ruling. Keys are F6's "Copy (ruled)" keys without the `list.` prefix;
// S6.2 added the summary panel's eight keys (S6.2d13). String literals only,
// so client components may import it. No em dash (C4.13). The "100" in
// `full` is ruled text; a test ties it to LIST_CAP.

export const LIST_COPY = Object.freeze({
  /** The top bar tab and the menu sheet item. */
  navTab: "List",
  /** The actions row's button. */
  add: "Add to list",
  /** The status region after a new entry is stored. */
  added: "Added to your list.",
  /** The status region after an identical tuple is replaced. */
  updated: "Updated in your list.",
  /** The link after a status line. */
  viewLink: "View list",
  /** The status region when the list holds LIST_CAP entries. */
  full: "Your list is full (100 cards). Remove one to add another.",
  /** The /list heading and page title. */
  heading: "Your list",
  /** The empty state's line. */
  empty: "Your list is empty. Check a card and add it here.",
  /** The empty state's link. */
  emptyCta: "Check a card",
  /** The /list link back to the entry form. */
  checkAnother: "Check another card",
  /** A row's remove button name: {card} is the card name. */
  remove: "Remove {card}",
  /** The Undo line: {card} is the removed card's name. */
  removed: "Removed {card}.",
  /** The Undo button. */
  undo: "Undo",
  /** A stale row's note. */
  stale: "Checked over a day ago. Prices may have moved.",
  /** A stale row's link to its check. */
  checkAgain: "Check again",
  /** The banner when the list lives in memory only. */
  sessionOnly: "This list will not be saved after you close this tab.",
  /** The status region when stored entries failed validation: {n} is how many. */
  dropped: "{n} saved cards could not be read and were removed.",
  /** A row whose requested finish fell back to Normal. */
  fallbackRow: "Normal price used",
  // The summary panel (S6.2; F6 §Aggregate). Facts only (C4 ruling 2 = A):
  // counts, totals, the difference and the Wait premium; no verdict.
  /** The summary panel's heading. */
  summaryHeading: "List summary",
  /** Priced rows by kind. */
  counts: "{buy} Buy, {fair} Fair, {wait} Wait",
  /** Total asking under total market: {pct} is one decimal, no sign. */
  totalsBelow: "Asking {asking} against {market} market, {pct}% below",
  /** Total asking over total market. */
  totalsAbove: "Asking {asking} against {market} market, {pct}% above",
  /** Total asking equal to total market, to the cent. */
  totalsEqual: "Asking {asking}, equal to market",
  /** The Wait premium with exactly one priced Wait row. */
  waitPremiumOne: "1 Wait card is {amount} over market",
  /** The Wait premium with two or more priced Wait rows. */
  waitPremiumMany: "{n} Wait cards are {amount} over market",
  /** Shown only when a row is excluded from the totals. */
  coverage: "{priced} of {total} cards priced",
} as const);

// The 404 page's strings (S2.14d7; AC-3). PROPOSED wording, awaiting Josh's
// ruling: the plan's "Wording for Josh" table holds one alternative for each.
// String literals only, so client components may import it. No em dash
// (C4.13). The page's link reuses LIST_COPY.emptyCta by reference (S2.14d8),
// since the copy lock gives each locked string one home.

export const NOT_FOUND_COPY = Object.freeze({
  /** The 404 page's heading and its page title. */
  heading: "Page not found",
  /** The line under the heading, before the link. */
  line: "There is no page at this address.",
} as const);

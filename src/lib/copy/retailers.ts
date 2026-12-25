// S13.1's retailer-link and affiliate-disclosure strings. Every string here
// is a proposal awaiting Josh's ruling (plan, "New copy"). `disclosure` is
// the first sentence of the affiliate line in docs/specs/attribution-footer.md
// ("At affiliate launch"), verbatim; retailers.test.ts compares it with the
// spec. `paidMarker` is the spec's per-link marker. Retailer names live with
// their link builders (src/lib/retailers). String literals only, so any
// component may import it.

export const RETAILER_COPY = Object.freeze({
  /** The links block's heading in the recommendation panel. */
  heading: "Retailer listings",
  /** A link's accessible name; it starts with the visible retailer name. */
  linkName: "{retailer}: {card} listing, opens in a new tab",
  /** Beside each affiliate-tagged link. */
  paidMarker: "Paid link",
  /** Under the links whenever one is affiliate-tagged; first on /disclosures. */
  disclosure:
    "When you buy through links on this site, Mox Market may earn a commission.",
  /** The link from the disclosure sentence to /disclosures. */
  disclosuresLink: "Affiliate disclosures",
  /** The /disclosures page's heading and title. */
  pageHeading: "Affiliate disclosures",
  /** Before the list of configured programs. */
  programsIntro: "Affiliate programs include:",
  /** In place of the list when no program is configured. */
  noPrograms:
    "Mox Market is not part of any affiliate program right now. Retailer links on this site are plain links.",
  /** True by construction (S13.1 AC-8); keep it true or remove it. */
  independence:
    "Recommendations are computed from price data before any retailer link is attached. Every recommendation shows the same retailer links.",
  /** The /disclosures page's link home. */
  home: "Back to Mox Market",
} as const);

/** The disclosures page's path. */
export const DISCLOSURES_PATH = "/disclosures";

// S13.1's retailer-link and affiliate-disclosure strings. Josh approved them
// on 2027-01-02 (ruling mox-pr57-copy = approve-fix; plan, "New copy"), with
// his own wording for `independence`. Changing one needs his ruling.
// `disclosure` is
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
  /** Under the links, which are all affiliate-tagged; first on /disclosures. */
  disclosure:
    "When you buy through links on this site, Mox Market may earn a commission.",
  /** The link from the disclosure sentence to /disclosures. */
  disclosuresLink: "Affiliate disclosures",
  /** The /disclosures page's heading and title. */
  pageHeading: "Affiliate disclosures",
  /** Before the list of configured programs. */
  programsIntro: "Affiliate programs include:",
  /** Josh's wording. True by construction (S13.1 AC-8); keep it true or remove it. */
  independence:
    "Recommendations are computed from price data before any retailer link is attached. Retailer links do not change with the recommendation.",
  /** The /disclosures page's link home. */
  home: "Back to Mox Market",
} as const);

/** The disclosures page's path. */
export const DISCLOSURES_PATH = "/disclosures";

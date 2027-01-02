// Retailer links (S13.1): the shared types. Types only, and nothing here or
// beside it imports the recommendation engine, React or Next (S13.1d5), so
// the links can never depend on a Buy / Fair / Wait result.

/**
 * The retailers with a link builder, in display order (S13.1d5). "ck" is
 * the second retailer; only its builder module spells its name.
 */
export const RETAILER_IDS = ["tcgplayer", "ck"] as const;
export type RetailerId = (typeof RETAILER_IDS)[number];

/**
 * The retailers a page may show. A retailer missing from this list has its
 * variable unread, its builder uncalled and its program unnamed.
 */
// "ck" is held: Josh's ruling mox-pr57-card-kingdom = tcg-only, 2027-01-02.
export const ENABLED_RETAILERS: readonly RetailerId[] = ["tcgplayer"];

/** The app's finishes (F1): "normal" is non-foil. */
export type RetailerFinish = "normal" | "foil" | "etched";

/** The card identity a builder reads. Every string is untrusted text. */
export interface RetailerCard {
  readonly name: string;
  readonly set: string;
  readonly collectorNumber: string;
  readonly finish: RetailerFinish;
  /** Scryfall's `tcgplayer_id`: the product for the normal and foil finishes. */
  readonly tcgplayerId?: number | null;
  /** Scryfall's `tcgplayer_etched_id`: the etched finish's own product. */
  readonly tcgplayerEtchedId?: number | null;
}

/**
 * One built link. Its href always carries a valid affiliate tag: a retailer
 * with no valid identifier gets no link at all (the unset rule, S13.1d2).
 */
export interface RetailerLink {
  readonly retailer: RetailerId;
  /** The retailer's display name. */
  readonly name: string;
  readonly href: string;
}

/**
 * Parsed affiliate identifiers. A field is null when its variable is unset,
 * empty, a placeholder or malformed, or its retailer is not enabled: the
 * retailer then gets no link (the unset rule, S13.1d2).
 */
export interface RetailerConfig {
  /** `https://<tracking host>/c/<partnerId>/<adId>/<campaignId>`, validated. */
  readonly tcgplayerLinkBase: string | null;
  /** The partner name the second retailer ("ck") issued, validated. */
  readonly ckPartner: string | null;
}

export const NO_AFFILIATES: RetailerConfig = Object.freeze({
  tcgplayerLinkBase: null,
  ckPartner: null,
});

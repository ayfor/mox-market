// Retailer links (S13.1): the shared types. Types only, and nothing here or
// beside it imports the recommendation engine, React or Next (S13.1d5), so
// the links can never depend on a Buy / Fair / Wait result.

/**
 * The retailers with a link builder, in display order (S13.1d5). "ck" is
 * the second retailer; only its builder module spells its name.
 */
export const RETAILER_IDS = ["tcgplayer", "ck"] as const;
export type RetailerId = (typeof RETAILER_IDS)[number];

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

/** One built link. `affiliate` is true only when the href carries a valid tag. */
export interface RetailerLink {
  readonly retailer: RetailerId;
  /** The retailer's display name. */
  readonly name: string;
  readonly href: string;
  readonly affiliate: boolean;
}

/**
 * Parsed affiliate identifiers. A field is null when its variable is unset,
 * empty, a placeholder or malformed: the retailer then gets a plain link
 * (the unset rule, S13.1d2).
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

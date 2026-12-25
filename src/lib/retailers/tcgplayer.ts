// TCGplayer links (S13.1). Formats and sources:
//
// - Product page: https://www.tcgplayer.com/product/<tcgplayer_id>
// - Search, when Scryfall gives no id:
//   https://www.tcgplayer.com/search/magic/product?productLineName=magic&q=<name>&view=grid
// - Affiliate link: <link base>?u=<the plain link, encoded>, where the link
//   base is https://<tracking host>/c/<partnerId>/<adId>/<campaignId>.
//
// What is and is not confirmed:
//
// - The two destinations, the `u` deep-link parameter and the
//   partner.tcgplayer.com host were observed in Scryfall's public card objects
//   (purchase_uris.tcgplayer) on 2026-12-24. Those are Scryfall's links, not
//   Mox Market's
// - The base shape and the tcgplayer.pxf.io host come from the vault pack's
//   B.1, which marks them unconfirmed, so both are unverified until enrollment
// - Whether a link Impact issues to Mox Market works as the base plus `u` alone
//   (Scryfall's carry a subId1 as well) is also unverified until enrollment
//
// Josh confirms all three against the link Impact issues before the variable
// is set (plan, open call 4). Scryfall's own partner ids are never used: the
// base comes only from configuration.
//
// Finish: one product id covers normal and foil; the etched finish has its
// own id. No finish filter parameter is cited anywhere, so none is added.
import { isAllowedUrl, searchName } from "./allowlist";
import type { RetailerCard, RetailerLink } from "./types";

export const TCGPLAYER_NAME = "TCGplayer";
export const TCGPLAYER_HOST = "www.tcgplayer.com";
/**
 * The hosts a link base may use: the pack's (unconfirmed) and the one seen
 * in Scryfall's links. A different issued host needs a code change.
 */
export const TCGPLAYER_TRACKING_HOSTS = [
  "tcgplayer.pxf.io",
  "partner.tcgplayer.com",
] as const;

const ID = "[1-9][0-9]{0,11}";
const LINK_BASE = new RegExp(
  `^https://(?:${TCGPLAYER_TRACKING_HOSTS.map((h) => h.replaceAll(".", "\\.")).join("|")})/c/${ID}/${ID}/${ID}$`,
);

/**
 * The configured link base, or null (S13.1d2, S13.1d3). Exact match only: no
 * trimming, no query, no trailing slash, each id a positive integer. Anything
 * else, a placeholder included, reads as unset.
 */
export function parseTcgplayerLinkBase(raw: string | undefined): string | null {
  if (raw === undefined || !LINK_BASE.test(raw)) return null;
  return isAllowedUrl(raw, TCGPLAYER_TRACKING_HOSTS) ? raw : null;
}

const isProductId = (id: number | null | undefined): id is number =>
  typeof id === "number" && Number.isSafeInteger(id) && id > 0;

/** The plain TCGplayer URL for a card, or null when none can be built. */
export function tcgplayerDestination(card: RetailerCard): string | null {
  const id =
    card.finish === "etched" ? card.tcgplayerEtchedId : card.tcgplayerId;
  if (isProductId(id)) return `https://${TCGPLAYER_HOST}/product/${id}`;
  const name = searchName(card.name);
  if (name === null) return null;
  const url = new URL(`https://${TCGPLAYER_HOST}/search/magic/product`);
  url.searchParams.set("productLineName", "magic");
  url.searchParams.set("q", name);
  url.searchParams.set("view", "grid");
  return url.href;
}

/**
 * The TCGplayer link: affiliate-tagged when `linkBase` is a parsed base, the
 * plain destination otherwise. Null when no destination can be built.
 */
export function tcgplayerLink(
  card: RetailerCard,
  linkBase: string | null,
): RetailerLink | null {
  const destination = tcgplayerDestination(card);
  if (destination === null || !isAllowedUrl(destination, [TCGPLAYER_HOST])) {
    return null;
  }
  // Re-parsed here, so a caller cannot pass an unvalidated base.
  const base = parseTcgplayerLinkBase(linkBase ?? undefined);
  if (base === null) {
    return {
      retailer: "tcgplayer",
      name: TCGPLAYER_NAME,
      href: destination,
      affiliate: false,
    };
  }
  const url = new URL(base);
  url.searchParams.set("u", destination);
  if (!isAllowedUrl(url.href, TCGPLAYER_TRACKING_HOSTS)) return null;
  return {
    retailer: "tcgplayer",
    name: TCGPLAYER_NAME,
    href: url.href,
    affiliate: true,
  };
}

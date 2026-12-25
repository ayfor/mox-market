// Card Kingdom links (S13.1). Format and sources:
//
// - Search: https://www.cardkingdom.com/catalog/search?search=header&filter[name]=<name>
// - Affiliate link: the same, plus partner=<the issued partner name>.
//
// Vault pack B.2 ("?partner=NAME&partner_args=<free text>", verified live via
// MTGGoldfish) and the legal note's Archidekt precedent URL. partner_args is
// optional free text and is omitted until Card Kingdom says what they want.
// The search is by name and shows every finish, so the finish adds nothing.
import { isAllowedUrl, searchName } from "./allowlist";
import type { RetailerCard, RetailerLink } from "./types";

export const CARD_KINGDOM_NAME = "Card Kingdom";
export const CARD_KINGDOM_HOST = "www.cardkingdom.com";

const PARTNER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Values that are someone's placeholder, never an issued name. */
const PLACEHOLDERS = new Set([
  "name",
  "partner",
  "placeholder",
  "replace-me",
  "replace_me",
  "replaceme",
  "changeme",
  "change-me",
  "your-partner-name",
  "your_partner_name",
  "example",
  "todo",
  "tbd",
  "test",
  "none",
  "null",
  "undefined",
  "xxx",
]);

/**
 * The configured partner name, or null (S13.1d2, S13.1d3). Exact match only:
 * no trimming. Empty, malformed and placeholder values read as unset.
 */
export function parseCardKingdomPartner(
  raw: string | undefined,
): string | null {
  if (raw === undefined || !PARTNER.test(raw)) return null;
  return PLACEHOLDERS.has(raw.toLowerCase()) ? null : raw;
}

/**
 * The Card Kingdom link: affiliate-tagged when `partner` is a parsed name,
 * the plain search otherwise. Null when the name gives no search.
 */
export function cardKingdomLink(
  card: RetailerCard,
  partner: string | null,
): RetailerLink | null {
  const name = searchName(card.name);
  if (name === null) return null;
  const url = new URL(`https://${CARD_KINGDOM_HOST}/catalog/search`);
  url.searchParams.set("search", "header");
  url.searchParams.set("filter[name]", name);
  // Re-parsed here, so a caller cannot pass an unvalidated name.
  const tag = parseCardKingdomPartner(partner ?? undefined);
  if (tag !== null) url.searchParams.set("partner", tag);
  if (!isAllowedUrl(url.href, [CARD_KINGDOM_HOST])) return null;
  return {
    retailer: "cardkingdom",
    name: CARD_KINGDOM_NAME,
    href: url.href,
    affiliate: tag !== null,
  };
}

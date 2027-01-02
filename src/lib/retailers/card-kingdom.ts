// Card Kingdom links (S13.1). Held: this retailer is not in ENABLED_RETAILERS
// (Josh's ruling mox-pr57-card-kingdom = tcg-only, 2027-01-02), so no page
// calls this builder and its variable is not read. Format and sources:
//
// - Search: https://www.cardkingdom.com/catalog/search?search=header&filter[name]=<name>
// - Affiliate link: the same, plus partner=<the issued partner name>.
//
// Vault pack B.2 ("?partner=NAME&partner_args=<free text>", verified live via
// MTGGoldfish) and the legal note's Archidekt precedent URL. partner_args is
// optional free text and is omitted until Card Kingdom says what they want.
// The search is by name and shows every finish, so the finish adds nothing.
import { isAllowedUrl, searchName } from "./allowlist";
//
// This is the one source file that spells the retailer's name, host and
// variable (tests/contract/site-footer.test.ts lists it). Its siblings use
// the "ck" prefix, so they stay under the footer's false-claim scan.
import type { RetailerCard, RetailerLink } from "./types";

export const CK_NAME = "Card Kingdom";
export const CK_HOST = "www.cardkingdom.com";
/** The server-side variable that holds the issued partner name. */
export const CK_PARTNER_ENV = "CARDKINGDOM_PARTNER";

const PARTNER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/**
 * Values that are someone's placeholder, never an issued name, compared
 * after folding case, "_" and "-" (so CHANGE_ME, change-me and ChangeMe are
 * one entry). Best-effort: a list cannot know every placeholder, so the
 * real guard is that Josh sets the variable only to a name the retailer
 * issued. A run of "x" is refused by pattern.
 */
const PLACEHOLDERS = new Set([
  "name",
  "yourname",
  "partner",
  "partnername",
  "yourpartner",
  "yourpartnername",
  "affiliate",
  "affiliatename",
  "affiliateid",
  "placeholder",
  "replace",
  "replaceme",
  "change",
  "changeme",
  "insert",
  "inserthere",
  "example",
  "sample",
  "dummy",
  "todo",
  "tbd",
  "test",
  "none",
  "null",
  "undefined",
]);
const X_RUN = /^x+$/;

/** True when the value, folded, is a known placeholder. */
function isPlaceholder(value: string): boolean {
  const folded = value.toLowerCase().replace(/[_-]/g, "");
  return PLACEHOLDERS.has(folded) || X_RUN.test(folded);
}

/**
 * The configured partner name, or null (S13.1d2, S13.1d3). Exact match only:
 * no trimming. Empty, malformed and placeholder values read as unset.
 */
export function parseCkPartner(raw: string | undefined): string | null {
  if (raw === undefined || !PARTNER.test(raw)) return null;
  return isPlaceholder(raw) ? null : raw;
}

/**
 * The Card Kingdom link, affiliate-tagged. Null when `partner` is not a
 * valid name (the unset rule is "omit", S13.1d2) or the card's name gives
 * no search.
 */
export function ckLink(
  card: RetailerCard,
  partner: string | null,
): RetailerLink | null {
  // Re-parsed here, so a caller cannot pass an unvalidated name.
  const tag = parseCkPartner(partner ?? undefined);
  if (tag === null) return null;
  const name = searchName(card.name);
  if (name === null) return null;
  const url = new URL(`https://${CK_HOST}/catalog/search`);
  url.searchParams.set("search", "header");
  url.searchParams.set("filter[name]", name);
  url.searchParams.set("partner", tag);
  if (!isAllowedUrl(url.href, [CK_HOST])) return null;
  return { retailer: "ck", name: CK_NAME, href: url.href };
}

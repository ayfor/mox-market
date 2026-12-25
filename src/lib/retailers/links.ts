// The retailer registry (S13.1): every link for one card, in a fixed order,
// and the programs whose identifiers are configured. Pure: configuration is
// an argument, never read here (S13.1d1).
//
// The unset rule (S13.1d2): a retailer whose identifier is unset, empty, a
// placeholder or malformed gets its plain link, with no affiliate parameter.
import {
  CARD_KINGDOM_NAME,
  cardKingdomLink,
  parseCardKingdomPartner,
} from "./card-kingdom";
import {
  parseTcgplayerLinkBase,
  TCGPLAYER_NAME,
  tcgplayerLink,
} from "./tcgplayer";
import type { RetailerCard, RetailerConfig, RetailerLink } from "./types";

/** The environment variables that hold the identifiers; server-side only. */
export const RETAILER_ENV = Object.freeze({
  tcgplayerLinkBase: "TCGPLAYER_AFFILIATE_LINK_BASE",
  cardKingdomPartner: "CARDKINGDOM_PARTNER",
} as const);

/** Parses the identifiers out of an environment-shaped record. */
export function parseRetailerConfig(
  env: Readonly<Record<string, string | undefined>>,
): RetailerConfig {
  return {
    tcgplayerLinkBase: parseTcgplayerLinkBase(
      env[RETAILER_ENV.tcgplayerLinkBase],
    ),
    cardKingdomPartner: parseCardKingdomPartner(
      env[RETAILER_ENV.cardKingdomPartner],
    ),
  };
}

/** Every link for the card: TCGplayer, then Card Kingdom; a null is left out. */
export function buildRetailerLinks(
  card: RetailerCard,
  config: RetailerConfig,
): RetailerLink[] {
  return [
    tcgplayerLink(card, config.tcgplayerLinkBase),
    cardKingdomLink(card, config.cardKingdomPartner),
  ].filter((link): link is RetailerLink => link !== null);
}

/** The display names of the programs with a valid identifier (S13.1d8). */
export function enrolledPrograms(config: RetailerConfig): string[] {
  const names: string[] = [];
  if (parseTcgplayerLinkBase(config.tcgplayerLinkBase ?? undefined) !== null) {
    names.push(TCGPLAYER_NAME);
  }
  if (
    parseCardKingdomPartner(config.cardKingdomPartner ?? undefined) !== null
  ) {
    names.push(CARD_KINGDOM_NAME);
  }
  return names;
}

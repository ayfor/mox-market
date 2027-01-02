// The retailer registry (S13.1): every link for one card, in a fixed order,
// and the programs whose identifiers are configured. Pure: configuration is
// an argument, never read here (S13.1d1).
//
// The unset rule (S13.1d2; Josh's ruling mox-pr57-unset-rule = omit,
// 2027-01-02): a retailer whose identifier is unset, empty, a placeholder or
// malformed gets no link. A retailer outside ENABLED_RETAILERS gets none
// either, whatever its identifier, and is never named as a program.
import {
  CK_NAME,
  CK_PARTNER_ENV,
  ckLink,
  parseCkPartner,
} from "./card-kingdom";
import {
  parseTcgplayerLinkBase,
  TCGPLAYER_NAME,
  tcgplayerLink,
} from "./tcgplayer";
import {
  ENABLED_RETAILERS,
  RETAILER_IDS,
  type RetailerCard,
  type RetailerConfig,
  type RetailerId,
  type RetailerLink,
} from "./types";

/** The environment variables that hold the identifiers; server-side only. */
export const RETAILER_ENV = Object.freeze({
  tcgplayerLinkBase: "TCGPLAYER_AFFILIATE_LINK_BASE",
  ckPartner: CK_PARTNER_ENV,
} as const);

const isEnabled = (id: RetailerId) => ENABLED_RETAILERS.includes(id);

/**
 * Parses the identifiers out of an environment-shaped record. A retailer
 * that is not enabled has its variable left unread.
 */
export function parseRetailerConfig(
  env: Readonly<Record<string, string | undefined>>,
): RetailerConfig {
  return {
    tcgplayerLinkBase: isEnabled("tcgplayer")
      ? parseTcgplayerLinkBase(env[RETAILER_ENV.tcgplayerLinkBase])
      : null,
    ckPartner: isEnabled("ck")
      ? parseCkPartner(env[RETAILER_ENV.ckPartner])
      : null,
  };
}

/** Each retailer's builder and display name, by id. */
const RETAILERS: Readonly<
  Record<
    RetailerId,
    {
      readonly name: string;
      readonly link: (
        card: RetailerCard,
        config: RetailerConfig,
      ) => RetailerLink | null;
    }
  >
> = {
  tcgplayer: {
    name: TCGPLAYER_NAME,
    link: (card, config) => tcgplayerLink(card, config.tcgplayerLinkBase),
  },
  ck: {
    name: CK_NAME,
    link: (card, config) => ckLink(card, config.ckPartner),
  },
};

/**
 * Every link for the card: the enabled retailers with a valid identifier,
 * in RETAILER_IDS order. Empty when none is configured.
 */
export function buildRetailerLinks(
  card: RetailerCard,
  config: RetailerConfig,
): RetailerLink[] {
  return RETAILER_IDS.filter(isEnabled)
    .map((id) => RETAILERS[id].link(card, config))
    .filter((link): link is RetailerLink => link !== null);
}

/** True when the retailer's identifier in `config` is valid. */
function isConfigured(id: RetailerId, config: RetailerConfig): boolean {
  return id === "tcgplayer"
    ? parseTcgplayerLinkBase(config.tcgplayerLinkBase ?? undefined) !== null
    : parseCkPartner(config.ckPartner ?? undefined) !== null;
}

/**
 * The display names of the enabled programs with a valid identifier
 * (S13.1d8), in RETAILER_IDS order.
 */
export function enrolledPrograms(config: RetailerConfig): string[] {
  return RETAILER_IDS.filter(
    (id) => isEnabled(id) && isConfigured(id, config),
  ).map((id) => RETAILERS[id].name);
}

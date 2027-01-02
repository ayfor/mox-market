// F12's MCP server strings (S12.1d18; AC-12): the server description, the
// two tools' titles and descriptions, their field descriptions and the
// error lines the site has no string for. Labels, not locked copy, until
// Josh rules (F12 open question 3). Every string sits under S1.3's
// forbidden-phrase lint and copy hygiene, like every module under
// src/lib/copy; none holds an em dash. Strings the site already has (the
// footer lines, the source label, the disclaimer, the reason sentences and
// the message panels) are imported where they are used, never retyped here.
// String literals only.

export const MCP_COPY = Object.freeze({
  /** The server's description; the footer lines follow it (S12.1d17). */
  serverDescription:
    "Mox Market checks whether an asking price for a Magic: The Gathering card is a good price. It answers Buy, Fair or Wait with a one-sentence reason drawn from observed daily market prices, and it lists a card's printings. It saves nothing.",
  evaluatePriceTitle: "Evaluate an asking price",
  evaluatePriceDescription:
    "Check whether an asking price for one Magic: The Gathering card is a good price. Answers Buy, Fair or Wait with a confidence level and a one-sentence reason from observed daily market prices, or insufficient data when the card has too little price history. The price is in US dollars unless currency is cad. The finish is normal or foil. To price one printing, pass its id from find_printings as printing; without one, the site's default printing is used.",
  findPrintingsTitle: "Find a card's printings",
  findPrintingsDescription:
    "List the paper printings of one Magic: The Gathering card by its exact name, in the order the site offers them, each with the id evaluate_price takes as printing. No prices.",
  fields: Object.freeze({
    card: "The card's name, as on the card.",
    price: "The asking price, from 0.01 to 100000, with at most two decimals.",
    currency: "The asking price's currency: usd (the default) or cad.",
    finish: "The finish: normal (the default) or foil.",
    printing: "A printing id from find_printings.",
    findCard: "The card's exact name.",
  }),
  /** AC-10: the call budget is spent. */
  rateLimited:
    "Too many requests to Mox Market right now. Try again in a minute.",
  /** After UI_COPY.ambiguousCard (S12.1 Deviation 3). */
  ambiguousHint: "Give the card's exact name.",
  /** After UI_COPY.validationError for a malformed printing (S12.1 Deviation 4). */
  printingHint: "A printing is an id from find_printings.",
  /** The text block's market line, the page's money formatter filling it. */
  marketLine: "Market price: {price}",
  /**
   * The text block's printing line (review P2): the card, the page's
   * printing line and the applied finish, so a client that reads only
   * content knows which printing was priced.
   */
  printingLine: "Printing: {name}, {printing}, {finish}",
  /** The 413 body's message, worded as the MCP library words its own. */
  payloadTooLarge:
    "Payload Too Large: Request body must not exceed {bytes} bytes",
} as const);

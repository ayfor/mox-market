// S2.9's currency strings (Deviation 1): the selector's label and option
// names, the CAD marker, the reference-rate note and the unavailable reason.
// Josh approved all of them on 2026-12-13 ("wording approved"). Before that
// no ruled wording existed for any of them, so each was plain wording for Josh
// to rule on; S1.3's copy checks cover this module like every module under
// src/lib/copy. USD's sign stays FORM_LABELS.pricePrefix ("$"), its one
// home. String literals only, so client components may import it.

export const CURRENCY_COPY = Object.freeze({
  /** The selector's visible label and accessible name, and the sheet group's heading. */
  label: "Currency",
  /**
   * Under the data footer's source label whenever amounts show in CAD. It
   * names the Bank of Canada, which its terms require. {date} is "Dec 11",
   * {rate} is "1.4371".
   */
  rateNote:
    "CAD amounts are converted from USD at the Bank of Canada daily rate for {date}: 1 USD = {rate} CAD. Indicative only.",
  /** CAD with no usable rate: the disabled option's reason, the footer note and the CAD-priced message. */
  unavailable: "CAD is unavailable: no current exchange rate.",
} as const);

/** The currency codes on the selector's button and options. */
export const CURRENCY_CODES = Object.freeze({
  usd: "USD",
  cad: "CAD",
} as const);

/** The CAD marker before every CAD amount and in the price fields (S2.9d5). */
export const CURRENCY_SIGNS = Object.freeze({
  cad: "CA$",
} as const);

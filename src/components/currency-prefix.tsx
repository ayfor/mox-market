// The price fields' persistent currency sign (Josh, Vercel comment
// PgoXfkalOERL and his 2026-12-13 ruling: every price input). It wraps one
// price input and draws "$" at the field's start, outside the input: never
// part of its value, so the validator and the URL see exactly what they did
// before; aria-hidden, so the field keeps its accessible name; not
// focusable, and neither selectable nor clickable (CSS), so a click on it
// lands in the input. Each field's stylesheet places it (currency-prefix.css
// has the shared rules). S2.9 (S2.9d16): the sign is the page's currency,
// "$" for USD and "CA$" for CAD, from the CurrencyProvider, in the same
// placeholder grey ("keep the $ grey", Josh 2026-12-13); the wrapper's
// data-currency (CAD only, so USD markup is unchanged) sets its advance.
import { currencySign } from "@/lib/currency/amount";
import type { Currency } from "@/lib/currency/consts";
import type { ReactNode } from "react";
import "./currency-prefix.css";
import { useCurrency } from "./currency-provider";

/** The leading signs a field of each currency strips (any case). */
const OWN_SIGN: Readonly<Record<Currency, RegExp>> = {
  usd: /^\s*(?:us)?\$\s*/i,
  cad: /^\s*(?:ca)?\$\s*/i,
};

/**
 * The field's text without a leading sign of the field's own currency the
 * user typed or pasted, which the prefix already shows ("$5" would read
 * "$ $5", "CA$5" "CA$ CA$5"; S2.9d16): "$" or "US$" in a USD field, "$" or
 * "CA$" in a CAD field. The other currency's sign stays in the text (critique
 * M2), so "US$50" pasted into a CAD field fails validation instead of being
 * read silently as CA$50. The price parser strips every "$" and space
 * anyway (normalisePrice), so this changes what the field shows, never the
 * price it submits.
 */
export function withoutTypedSign(
  text: string,
  currency: Currency = "usd",
): string {
  return text.replace(OWN_SIGN[currency], "");
}

export interface CurrencyPrefixProps {
  /** The wrapper's extra class, which the field's stylesheet places. */
  readonly className?: string;
  /** The price input. */
  readonly children: ReactNode;
}

export function CurrencyPrefix({ className, children }: CurrencyPrefixProps) {
  const { currency } = useCurrency();
  return (
    <span
      className={
        className ? `mm-currency-field ${className}` : "mm-currency-field"
      }
      data-currency={currency === "usd" ? undefined : currency}
    >
      {children}
      <span className="mm-currency-prefix" aria-hidden="true">
        {currencySign(currency)}
      </span>
    </span>
  );
}

// The price fields' persistent currency sign (Josh, Vercel comment
// PgoXfkalOERL and his 2026-12-13 ruling: every price input). It wraps one
// price input and draws "$" at the field's start, outside the input: never
// part of its value, so the validator and the URL see exactly what they did
// before; aria-hidden, so the field keeps its accessible name; not
// focusable, and neither selectable nor clickable (CSS), so a click on it
// lands in the input. Each field's stylesheet places it (currency-prefix.css
// has the shared rules). S2.9's currency selector changes only the sign.
import { FORM_LABELS } from "@/lib/copy/result-labels";
import type { ReactNode } from "react";
import "./currency-prefix.css";

/**
 * The field's text without a leading "$" the user typed or pasted, which
 * the prefix already shows ("$5" would read "$ $5"). The price parser strips
 * every "$" and space anyway (normalisePrice), so this changes what the
 * field shows, never the price it submits.
 */
export function withoutTypedSign(text: string): string {
  return text.replace(/^\s*\$\s*/, "");
}

export interface CurrencyPrefixProps {
  /** The wrapper's extra class, which the field's stylesheet places. */
  readonly className?: string;
  /** The price input. */
  readonly children: ReactNode;
}

export function CurrencyPrefix({ className, children }: CurrencyPrefixProps) {
  return (
    <span
      className={
        className ? `mm-currency-field ${className}` : "mm-currency-field"
      }
    >
      {children}
      <span className="mm-currency-prefix" aria-hidden="true">
        {FORM_LABELS.pricePrefix}
      </span>
    </span>
  );
}

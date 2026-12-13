"use client";

// The result page's price dock (S2.5 AC-10, S2.5d9): below 768 px the ok
// panel (insufficient_data included) ends in a dock with one field, "Your
// price", and one action, Evaluate. CSS shows it only below 768 px, where it
// sticks to the bottom of the viewport. A submit validates with the entry
// forms' parser: an invalid price shows the validation string under the
// field and never navigates; the URL's own price (normalised) changes
// nothing; a new price navigates query-only to the same card, with the
// evaluated printing and the requested finish written out, so a dock submit
// never re-defaults either (selectionHref with a price). It writes the
// one-shot submit marker under the key the landing page reads
// (consumerMarkerKey), since it is a submit, and returns focus to its
// Evaluate button, not the field, so a phone keyboard does not reopen.
// The panel remounts per query, so the field always starts at the URL price.
// The field keeps a "$" before its text (CurrencyPrefix; Josh, 2026-12-13),
// outside its value, so the href is built from the same text as before.
// S2.9 (S2.9d9): the field starts at the amount the page shows, which the
// server passes in (the typed amount, or a USD price converted for a CAD
// display), and a new price writes the page's currency as `cur`. That
// amount unchanged navigates nowhere.
import { FORM_LABELS } from "@/lib/copy/result-labels";
import { markSubmit } from "@/lib/entry-submit";
import {
  normalisePrice,
  parsePriceCents,
} from "@/lib/evaluation/result-params";
import { UI_COPY, type ShownFinish } from "@/lib/recommendation/ui-copy";
import { selectionHref } from "@/lib/selection-href";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CurrencyPrefix, withoutTypedSign } from "./currency-prefix";
import { useCurrency } from "./currency-provider";
import "./price-dock.css";
import { useResultNavigation } from "./result-navigation";

export interface PriceDockProps {
  /** The evaluated printing's Scryfall id. */
  readonly printing: string;
  /** The requested finish, as the selectors show it. */
  readonly finish: ShownFinish;
  /**
   * The amount the field starts at, in the page's currency (S2.9d9);
   * absent is the URL's price, normalised.
   */
  readonly shownPrice?: string;
}

export function PriceDock({ printing, finish, shownPrice }: PriceDockProps) {
  const navigation = useResultNavigation();
  const searchParams = useSearchParams();
  const { currency, selectable } = useCurrency();
  const urlPrice =
    shownPrice ?? normalisePrice(searchParams.get("price") ?? "");
  const [price, setPrice] = useState(urlPrice);
  const [error, setError] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const inputId = `${id}-price`;
  const errorId = `${id}-error`;
  const { takeFocus } = navigation;

  // The dock a dock submit pushed takes its focus request (S2.5d9).
  const shownHref = selectionHref(searchParams, { printing, finish });
  useEffect(() => {
    const request = takeFocus(["dock"]);
    if (request !== null && request.href === shownHref) button.current?.focus();
  }, [takeFocus, shownHref]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (parsePriceCents(price) === null) {
      setError(true);
      return;
    }
    const next = normalisePrice(price);
    // Nothing to recompute: the URL already evaluates this price.
    if (next === urlPrice) return;
    const href = selectionHref(
      searchParams,
      { printing, finish },
      next,
      selectable ? currency : undefined,
    );
    // The marker first, under the key the page it lands on reads.
    markSubmit(window.location.pathname + href);
    navigation.navigate(href, { focus: "dock" });
  };

  return (
    <form className="mm-price-dock" onSubmit={submit} noValidate>
      <div className="mm-price-dock-field">
        <label className="mm-price-dock-label" htmlFor={inputId}>
          {FORM_LABELS.price}
        </label>
        <CurrencyPrefix className="mm-price-dock-currency">
          <input
            id={inputId}
            className="mm-price-dock-input"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={price}
            aria-invalid={error || undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => {
              setPrice(withoutTypedSign(event.target.value, currency));
              setError(false);
            }}
          />
        </CurrencyPrefix>
      </div>
      <button
        ref={button}
        type="submit"
        className="mm-price-dock-btn"
        aria-busy={navigation.isPending || undefined}
      >
        {FORM_LABELS.submit}
      </button>
      {error && (
        <p className="mm-price-dock-error" id={errorId} role="alert">
          {UI_COPY.validationError}
        </p>
      )}
    </form>
  );
}

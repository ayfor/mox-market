"use client";

// The currency selector (S2.9; AC-1; S2.9d13 to S2.9d15). Both
// presentations render and CSS shows one (S2.5d3): from 768 px a Headless
// UI Listbox in the top bar's right group (FinishSelect's pattern, S2.3d6),
// and below 768 px a "Currency" group of two toggle buttons in the menu
// sheet (FinishSelect's mobile toggles, S2.5d8), since the 56 px bar has no
// room. With no usable rate CAD is shown disabled with its reason, never
// hidden (S2.9d15). A change writes the mm_currency cookie in the browser
// (no server action, no database write), then on a result page with a valid
// query navigates query-only to the same card, printing and finish with the
// price converted once (currencyHref), or the typed price restored when it
// switches back (critique L1); elsewhere it changes the page's currency in
// place, so the price fields' sign and the next submit follow. The stored
// rate streams in under its own Suspense (critique S29-SCHEMA-1).
// A switch writes no submit marker and parks no log, so nothing is logged.
import { CURRENCY_CODES, CURRENCY_COPY } from "@/lib/copy/currency";
import {
  CURRENCIES,
  CURRENCY_COOKIE,
  CURRENCY_COOKIE_MAX_AGE,
  type Currency,
  type UsableRate,
} from "@/lib/currency/consts";
import {
  currencyHref,
  switchTarget,
  typedPriceOf,
  type SwitchOrigin,
} from "@/lib/currency/href";
import {
  Field,
  Label,
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from "@headlessui/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useId } from "react";
import { useCurrency, useRate } from "./currency-provider";
import "./currency-select.css";
import { useResultNavigation } from "./result-navigation";
import { SelectChevron } from "./select-chevron";

/** The preference cookie (S2.9d13): the chosen currency and nothing else. */
export function preferenceCookie(currency: Currency, secure: boolean): string {
  const base = `${CURRENCY_COOKIE}=${currency}; Path=/; Max-Age=${CURRENCY_COOKIE_MAX_AGE}; SameSite=Lax`;
  return secure ? `${base}; Secure` : base;
}

/** Writes the preference cookie; Secure on an https page. */
export function writePreference(currency: Currency): void {
  try {
    document.cookie = preferenceCookie(
      currency,
      window.location.protocol === "https:",
    );
  } catch {
    // A blocked cookie only loses the preference; the switch still happens.
  }
}

/**
 * The last switch made on a result page (critique L1): module scope, so it
 * survives the navigation that remounts the bar's selector.
 */
let lastSwitch: SwitchOrigin | null = null;

/** Forgets the last switch (tests). */
export function forgetLastSwitch(): void {
  lastSwitch = null;
}

/** One change: the cookie, then a navigation or an in-place change. */
function useChoose(rate: UsableRate | null) {
  const { currency, resultSwitch, setCurrency } = useCurrency();
  const searchParams = useSearchParams();
  const navigation = useResultNavigation();
  return (next: Currency) => {
    if (next === currency) return;
    if (next === "cad" && rate === null) return;
    writePreference(next);
    if (!resultSwitch) {
      setCurrency(next);
      return;
    }
    // On a result page the new currency arrives with the server's props when
    // the navigation lands, so the fields never show the old amount under
    // the new sign while it is pending (critique L3). Switching back to the
    // typed currency restores the typed price (critique L1).
    const rateE4 = rate?.rateE4 ?? null;
    const from = typedPriceOf(searchParams);
    const target = switchTarget(searchParams, next, rateE4, lastSwitch);
    const href = currencyHref(searchParams, next, rateE4, lastSwitch);
    // A URL without `cur` is a USD price (S2.9d9).
    lastSwitch = {
      from,
      to: { price: target.price, cur: target.cur ?? "usd" },
    };
    navigation.navigate(href, { keepScroll: true });
  };
}

/** The top bar's Listbox, 768 px and up; nothing outside a provider. */
export function CurrencySelect() {
  if (!useCurrency().selectable) return null;
  // The rate streams in (critique S29-SCHEMA-1): until it lands the button
  // is the same and CAD reads as unavailable, so first paint never waits.
  return (
    <Suspense fallback={<CurrencyListbox rate={null} />}>
      <RatedListbox />
    </Suspense>
  );
}

function RatedListbox() {
  return <CurrencyListbox rate={useRate()} />;
}

function CurrencyListbox({ rate }: { rate: UsableRate | null }) {
  const { currency } = useCurrency();
  const choose = useChoose(rate);
  const reasonId = `${useId()}-reason`;
  const disabled = (option: Currency) => option === "cad" && rate === null;
  return (
    <Field className="mm-currency-select">
      <Label className="mm-currency-label">{CURRENCY_COPY.label}</Label>
      <Listbox value={currency} onChange={choose}>
        <ListboxButton className="mm-currency-button">
          <span className="mm-currency-value">{CURRENCY_CODES[currency]}</span>
          <SelectChevron />
        </ListboxButton>
        <ListboxOptions modal={false} className="mm-currency-options">
          {CURRENCIES.map((option) => (
            <ListboxOption
              key={option}
              value={option}
              disabled={disabled(option)}
              aria-describedby={disabled(option) ? reasonId : undefined}
              className="mm-currency-option"
            >
              {CURRENCY_CODES[option]}
              {disabled(option) && (
                <span className="mm-currency-reason" id={reasonId}>
                  {CURRENCY_COPY.unavailable}
                </span>
              )}
            </ListboxOption>
          ))}
        </ListboxOptions>
      </Listbox>
    </Field>
  );
}

/** The menu sheet's group, below 768 px; nothing outside a provider. */
export function CurrencyToggles() {
  if (!useCurrency().selectable) return null;
  return (
    <Suspense fallback={<CurrencyToggleGroup rate={null} />}>
      <RatedToggles />
    </Suspense>
  );
}

function RatedToggles() {
  return <CurrencyToggleGroup rate={useRate()} />;
}

/** Two toggles, 48 px tall. */
function CurrencyToggleGroup({ rate }: { rate: UsableRate | null }) {
  const { currency } = useCurrency();
  const choose = useChoose(rate);
  const id = useId();
  const headingId = `${id}-heading`;
  const reasonId = `${id}-reason`;
  return (
    <div className="mm-currency-sheet" role="group" aria-labelledby={headingId}>
      <p className="mm-currency-sheet-heading" id={headingId}>
        {CURRENCY_COPY.label}
      </p>
      <div className="mm-currency-toggles">
        {CURRENCIES.map((option) => {
          const off = option === "cad" && rate === null;
          return (
            <button
              key={option}
              type="button"
              className="mm-currency-toggle"
              aria-pressed={option === currency}
              disabled={off}
              aria-describedby={off ? reasonId : undefined}
              onClick={() => choose(option)}
            >
              {CURRENCY_CODES[option]}
            </button>
          );
        })}
      </div>
      {rate === null && (
        <p className="mm-currency-sheet-reason" id={reasonId}>
          {CURRENCY_COPY.unavailable}
        </p>
      )}
    </div>
  );
}

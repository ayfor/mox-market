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
// price converted once (currencyHref); elsewhere it changes the page's
// currency in place, so the price fields' sign and the next submit follow.
// A switch writes no submit marker and parks no log, so nothing is logged.
import { CURRENCY_CODES, CURRENCY_COPY } from "@/lib/copy/currency";
import {
  CURRENCIES,
  CURRENCY_COOKIE,
  CURRENCY_COOKIE_MAX_AGE,
  type Currency,
} from "@/lib/currency/consts";
import { currencyHref } from "@/lib/currency/href";
import {
  Field,
  Label,
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from "@headlessui/react";
import { useSearchParams } from "next/navigation";
import { useId } from "react";
import { useCurrency } from "./currency-provider";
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

/** One change: the cookie, then a navigation or an in-place change. */
function useChoose() {
  const { currency, rate, resultSwitch, setCurrency } = useCurrency();
  const searchParams = useSearchParams();
  const navigation = useResultNavigation();
  return (next: Currency) => {
    if (next === currency) return;
    if (next === "cad" && rate === null) return;
    writePreference(next);
    setCurrency(next);
    if (resultSwitch) {
      navigation.navigate(
        currencyHref(searchParams, next, rate?.rateE4 ?? null),
        { keepScroll: true },
      );
    }
  };
}

/** The top bar's Listbox, 768 px and up; nothing outside a provider. */
export function CurrencySelect() {
  return useCurrency().selectable ? <CurrencyListbox /> : null;
}

function CurrencyListbox() {
  const { currency, rate } = useCurrency();
  const choose = useChoose();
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
  return useCurrency().selectable ? <CurrencyToggleGroup /> : null;
}

/** Two toggles, 48 px tall. */
function CurrencyToggleGroup() {
  const { currency, rate } = useCurrency();
  const choose = useChoose();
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

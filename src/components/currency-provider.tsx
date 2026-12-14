"use client";

// The page's currency (S2.9d13, S2.9d16): what the price fields' sign shows,
// what a submit writes as `cur`, and what the top bar's selector shows. The
// server reads the mm_currency cookie before rendering and passes the
// currency here as a prop, so the first HTML already carries the right sign
// and selector value: no flash, and hydration renders the same tree.
//
// The stored rate arrives as a value when the page needed it to decide the
// currency (a CAD preference), and otherwise as a promise the server streams
// (critique S29-SCHEMA-1), so a USD visitor's page never waits on the rate
// read. Only the selector reads it (useRate, under its own Suspense).
//
// Off a result page the selector changes the currency in place
// (setCurrency); on one it navigates, and the new currency arrives with the
// server's props (critique L3). A new server value replaces any local choice.
// Outside a provider (the error page, tests) the currency is USD with no
// rate and no selector.
import type { Currency, UsableRate } from "@/lib/currency/consts";
import {
  createContext,
  use,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/** The stored rate, or the server's pending read of it. */
export type RateSource = UsableRate | null | Promise<UsableRate | null>;

export interface CurrencyContextValue {
  /** The fields' currency and the selector's value. */
  readonly currency: Currency;
  /** The stored rate when usable, or its pending read; read it with useRate. */
  readonly rate: RateSource;
  /**
   * True on a result page with a valid query: a switch navigates to the
   * converted URL (S2.9d11). False elsewhere: a switch changes the fields.
   */
  readonly resultSwitch: boolean;
  /**
   * The visitor prefers CAD and no rate is usable, so the page fell back to
   * USD: the price field says so (AC-5, critique S29-SPEC-2).
   */
  readonly rateNotice: boolean;
  /** True inside a provider: the top bar renders the selector. */
  readonly selectable: boolean;
  readonly setCurrency: (currency: Currency) => void;
}

const NO_PROVIDER: CurrencyContextValue = Object.freeze({
  currency: "usd",
  rate: null,
  resultSwitch: false,
  rateNotice: false,
  selectable: false,
  setCurrency: () => {},
});

const CurrencyContext = createContext<CurrencyContextValue>(NO_PROVIDER);

export interface CurrencyProviderProps {
  readonly currency: Currency;
  readonly rate: RateSource;
  readonly resultSwitch?: boolean;
  readonly rateNotice?: boolean;
  readonly children: ReactNode;
}

export function CurrencyProvider({
  currency: fromServer,
  rate,
  resultSwitch = false,
  rateNotice = false,
  children,
}: CurrencyProviderProps) {
  const [seen, setSeen] = useState(fromServer);
  const [currency, setCurrency] = useState(fromServer);
  // A server value that changed since the last render wins (a navigation).
  if (seen !== fromServer) {
    setSeen(fromServer);
    setCurrency(fromServer);
  }
  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      rate,
      resultSwitch,
      rateNotice,
      selectable: true,
      setCurrency,
    }),
    [currency, rate, resultSwitch, rateNotice],
  );
  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

/** The page's currency context; USD with no rate outside a provider. */
export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}

/**
 * The usable rate, or null. Suspends while the server's read is pending, so
 * call it only under a Suspense boundary (the selector has its own).
 */
export function useRate(): UsableRate | null {
  const { rate } = useCurrency();
  return isPending(rate) ? use(rate) : rate;
}

/** A thenable: the RSC stream's deserialised promise need not be a Promise. */
function isPending(rate: RateSource): rate is Promise<UsableRate | null> {
  return (
    rate !== null && typeof (rate as { then?: unknown }).then === "function"
  );
}

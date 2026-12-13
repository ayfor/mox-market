"use client";

// The page's currency (S2.9d13, S2.9d16): what the price fields' sign shows,
// what a submit writes as `cur`, and what the top bar's selector shows. The
// server reads the mm_currency cookie and the stored rate before rendering
// and passes them here as props, so the first HTML already carries the right
// sign and selector value: no flash, and hydration renders the same tree.
// The selector changes it in place (setCurrency); a new server value (a
// navigation that changed it) replaces any local choice. Outside a provider
// (the error page, tests) the currency is USD with no rate and no selector.
import type { Currency, UsableRate } from "@/lib/currency/consts";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export interface CurrencyContextValue {
  /** The fields' currency and the selector's value. */
  readonly currency: Currency;
  /** The stored rate when usable; null disables CAD (S2.9d15). */
  readonly rate: UsableRate | null;
  /**
   * True on a result page with a valid query: a switch navigates to the
   * converted URL (S2.9d11). False elsewhere: a switch changes the fields.
   */
  readonly resultSwitch: boolean;
  /** True inside a provider: the top bar renders the selector. */
  readonly selectable: boolean;
  readonly setCurrency: (currency: Currency) => void;
}

const NO_PROVIDER: CurrencyContextValue = Object.freeze({
  currency: "usd",
  rate: null,
  resultSwitch: false,
  selectable: false,
  setCurrency: () => {},
});

const CurrencyContext = createContext<CurrencyContextValue>(NO_PROVIDER);

export interface CurrencyProviderProps {
  readonly currency: Currency;
  readonly rate: UsableRate | null;
  readonly resultSwitch?: boolean;
  readonly children: ReactNode;
}

export function CurrencyProvider({
  currency: fromServer,
  rate,
  resultSwitch = false,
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
    () => ({ currency, rate, resultSwitch, selectable: true, setCurrency }),
    [currency, rate, resultSwitch],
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

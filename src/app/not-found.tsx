import type { Metadata } from "next";

import {
  CurrencyProvider,
  type RateSource,
} from "@/components/currency-provider";
import { NavBar } from "@/components/nav-bar";
import { LIST_COPY } from "@/lib/copy/list";
import { NOT_FOUND_COPY } from "@/lib/copy/not-found";
import type { Currency } from "@/lib/currency/consts";
import Link from "next/link";
// The result page's shell and grain, and /list's head and empty state
// (S2.14d2): existing classes only, no new style.
import "./[card]/result.css";
import { readPreference, todaysRate } from "./currency-rate";
import "./list/list.css";

// The site's 404 page (S2.14; AC-1, AC-2, AC-5). It replaces Next's built-in
// fallback, whose inline body style whitened the page (S2.14d9), and catches
// both unmatched URLs and the result route's notFound() (S2.14d1). No
// Scryfall call, no evaluation, no write. noindex (S2.14d6).
//
// Next renders this tree into every page's RSC payload (the root layout's
// notFound slot), not only on a 404. So it reads the rate only when the
// landing page would (a CAD preference), which every page already reads
// once per request: it adds no query to any other page (critique
// S2.14-BR-1, S2.14-SR1; S2.14d13). For a USD or no-preference visitor the
// rate is null, so CAD shows unavailable on this page (Deviation 1).

export const metadata: Metadata = {
  title: NOT_FOUND_COPY.heading,
  robots: { index: false, follow: false },
};

/** The page's currency and rate, as the landing page decides them (S2.14d13). */
async function pageCurrency(): Promise<{
  currency: Currency;
  rate: RateSource;
  rateNotice: boolean;
}> {
  const preference = await readPreference();
  if (preference !== "cad") {
    return { currency: "usd", rate: null, rateNotice: false };
  }
  const rate = await todaysRate();
  return {
    currency: rate !== null ? "cad" : "usd",
    rate,
    rateNotice: rate === null,
  };
}

export default async function NotFound() {
  const { currency, rate, rateNotice } = await pageCurrency();
  return (
    <CurrencyProvider currency={currency} rate={rate} rateNotice={rateNotice}>
      <div className="mm-app">
        <NavBar active="evaluate" />
        <main className="mm-stage mm-list-page">
          <div className="mm-list-head">
            <h1 className="mm-list-heading">{NOT_FOUND_COPY.heading}</h1>
          </div>
          <p className="mm-list-empty">
            {NOT_FOUND_COPY.line}{" "}
            <Link className="mm-list-empty-cta" href="/evaluate">
              {LIST_COPY.emptyCta}
            </Link>
          </p>
        </main>
      </div>
    </CurrencyProvider>
  );
}

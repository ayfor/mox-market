import type { Metadata } from "next";

import {
  CurrencyProvider,
  type RateSource,
} from "@/components/currency-provider";
import { NavBar } from "@/components/nav-bar";
import { RECOMMENDATION_DISCLAIMER } from "@/lib/copy/legal";
import { LIST_COPY } from "@/lib/copy/list";
import type { Currency } from "@/lib/currency/consts";
import { LIST_HEADING_ID } from "@/lib/list/consts";
import Link from "next/link";
import { readPreference, todaysRate } from "../currency-rate";
// The result page's shell, glass panel and badge palette (S6.1d12).
import "../[card]/result.css";
import { ListView } from "./list-view";
import "./list.css";

// The /list page (S6.1d12; F6 §UI, W2; AC-3, AC-7): a server shell around
// the client list. It reads only the display preference and the request's
// cached reference rate, exactly as /evaluate does; it calls no Scryfall
// client, runs no evaluation and writes nothing. The rows come from the
// browser's store after hydration, so the server HTML holds none. noindex:
// a list is one browser's. The recommendation disclaimer sits under the
// list region on every render (C4.05; S6.2 later puts its panel above it).

export const metadata: Metadata = {
  title: LIST_COPY.heading,
  robots: { index: false, follow: false },
};

/** The page's currency and rate, as /evaluate decides them (S2.9). */
async function pageCurrency(): Promise<{
  currency: Currency;
  rate: RateSource;
  rateNotice: boolean;
}> {
  const preference = await readPreference();
  if (preference !== "cad") {
    return { currency: "usd", rate: todaysRate(), rateNotice: false };
  }
  const rate = await todaysRate();
  return {
    currency: rate !== null ? "cad" : "usd",
    rate,
    rateNotice: rate === null,
  };
}

export default async function ListPage() {
  const { currency, rate, rateNotice } = await pageCurrency();
  return (
    <CurrencyProvider currency={currency} rate={rate} rateNotice={rateNotice}>
      <div className="mm-app">
        <NavBar active="list" />
        <main className="mm-stage mm-list-page">
          <div className="mm-list-head">
            <h1 id={LIST_HEADING_ID} className="mm-list-heading" tabIndex={-1}>
              {LIST_COPY.heading}
            </h1>
            <Link className="mm-list-check-another" href="/evaluate">
              {LIST_COPY.checkAnother}
            </Link>
          </div>
          <ListView />
          <p className="mm-list-disclaimer">{RECOMMENDATION_DISCLAIMER}</p>
        </main>
      </div>
    </CurrencyProvider>
  );
}

"use client";

import { CurrencyProvider } from "@/components/currency-provider";
import { NavBar } from "@/components/nav-bar";
import { LIST_COPY } from "@/lib/copy/list";
import { NOT_FOUND_COPY } from "@/lib/copy/not-found";
import type { Currency, UsableRate } from "@/lib/currency/consts";
import Link from "next/link";
// The result page's shell and grain, and /list's head and empty state
// (S2.14d2): existing classes only, no new style.
import "./[card]/result.css";
import "./list/list.css";

// The 404 page's markup (S2.14; AC-1, AC-2). Only ./not-found-lazy loads this
// module, with next/dynamic, so its client code and stylesheets reach the
// browser on a 404 and not with every other page (Codex review on PR #51).

export type NotFoundViewProps = {
  currency: Currency;
  rate: UsableRate | null;
  rateNotice: boolean;
};

export default function NotFoundView({
  currency,
  rate,
  rateNotice,
}: NotFoundViewProps) {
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

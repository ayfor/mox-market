import type { Metadata } from "next";

import { NOT_FOUND_COPY } from "@/lib/copy/not-found";
import type { Currency, UsableRate } from "@/lib/currency/consts";
import { readPreference, todaysRate } from "./currency-rate";
import { NotFoundLazy } from "./not-found-lazy";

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
//
// For the same reason the page's markup, its client components (the nav bar
// and the currency provider) and its two stylesheets live in
// ./not-found-view, which ./not-found-lazy loads with next/dynamic only when
// this tree renders. Imported here directly, they shipped as scripts and
// style preloads on every page (Codex review on PR #51; Deviation 11).

export const metadata: Metadata = {
  title: NOT_FOUND_COPY.heading,
  robots: { index: false, follow: false },
};

/** The page's currency and rate, as the landing page decides them (S2.14d13). */
async function pageCurrency(): Promise<{
  currency: Currency;
  rate: UsableRate | null;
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
    <NotFoundLazy currency={currency} rate={rate} rateNotice={rateNotice} />
  );
}

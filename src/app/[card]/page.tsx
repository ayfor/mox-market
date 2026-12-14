// The result route /[card]?price=&finish=&printing= (C1.06 = A; S2.1d5,
// S2.1d9, S2.3d2): an async server component. It validates the params
// before any Scryfall call (no price is the prefilled form and no call, S2.4
// AC-16), then streams the server-computed panel, a lookup miss or the error
// panel into a Suspense boundary keyed by the query, under the prefilled
// entry form. The form and the slot share one field, so a miss message
// describes the card field (S2.4d9). Renders write nothing (C1.28).
//
// S2.9: the page reads the mm_currency preference before it renders, and
// the stored rate first only for a CAD preference (requestRate, shared with
// the panel through React's cache; otherwise it streams to the selector), so
// the top bar's selector, the price fields' sign and the prefilled amount are
// right in the first HTML. The URL's `cur` wins over the preference (S2.9d9). The top bar sits inside the shared navigation so
// a currency switch shows the skeleton like any other switch.
//
// S7.1: generateMetadata gives the route its text-only link preview
// (share-metadata.ts), and the page's evaluation looks the card up through
// the same namedLookup, shared within the request and cached for an hour
// across requests (S7.1d11), so an unfurl and the page make one named call.
import { CurrencyProvider } from "@/components/currency-provider";
import { EntryForm } from "@/components/entry-form";
import { NavBar } from "@/components/nav-bar";
import { ResultField } from "@/components/result-field";
import { ResultNavigationProvider } from "@/components/result-navigation";
import { centsToAmount } from "@/lib/currency/amount";
import type { Currency, UsableRate } from "@/lib/currency/consts";
import { usdToCadCents } from "@/lib/currency/convert";
import {
  normalisePrice,
  parseResultParams,
  type ResultParams,
  type ResultSearchParams,
} from "@/lib/evaluation/result-params";
import { namedLookup } from "@/lib/scryfall-named-cache";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { readPreference, todaysRate } from "../currency-rate";
import { pageEvaluationDeps } from "./page-deps";
import { ResultPanel } from "./result-panel";
import { ResultSlot, SlotSkeleton } from "./result-slot";
import "./result.css";
import { shareMetadata } from "./share-metadata";

interface ResultPageProps {
  params: Promise<{ card: string }>;
  searchParams: Promise<ResultSearchParams>;
}

/**
 * The link preview (S7.1d7, S7.1d8): the resolved name and the typed price,
 * or the generic title; always noindex (C1.28 = A). No evaluation, no
 * history or preference read, no write; a CAD link reads the request's
 * cached rate, as the page's evaluation does (S7.1d16).
 */
export async function generateMetadata({
  params,
  searchParams,
}: ResultPageProps): Promise<Metadata> {
  const [{ card }, search] = await Promise.all([params, searchParams]);
  return shareMetadata(card, search, namedLookup, todaysRate);
}

type Shown = Exclude<ResultParams, { kind: "not_found" }>;

/**
 * The page's currency (S2.9d9): a URL `cur` as given; otherwise a typed
 * price is USD, as a link without `cur` means (critique M1: the form state
 * too, so "74.99" never shows under "CA$"); otherwise the preference, CAD
 * only while a rate is usable (AC-5).
 */
function pageCurrency(
  parsed: Shown,
  preference: Currency | null,
  rate: UsableRate | null,
): Currency {
  if (parsed.kind === "ok") {
    if (parsed.curFromUrl) return parsed.priceCurrency;
  } else if (parsed.priceCurrency !== null) {
    return parsed.priceCurrency;
  } else if (parsed.price.trim() !== "") {
    return "usd";
  }
  return preference === "cad" && rate !== null ? "cad" : "usd";
}

/**
 * The price the form shows: a valid one normalised ("$5" as "5", S2.4d9); a
 * blank one empty (AC-16); an invalid one as typed, so the error points at
 * what was typed. A USD price on a page shown in CAD shows its CAD amount
 * (S2.9d9), so the field and its "CA$" agree.
 */
function shownPrice(
  parsed: Shown,
  currency: Currency,
  rate: UsableRate | null,
) {
  if (parsed.kind === "ok") {
    if (parsed.priceCurrency === "usd" && currency === "cad" && rate !== null) {
      return centsToAmount(usdToCadCents(parsed.askingPriceCents, rate.rateE4));
    }
    return normalisePrice(parsed.price);
  }
  return parsed.price.trim() === "" ? "" : parsed.price;
}

export default async function ResultPage({
  params,
  searchParams,
}: ResultPageProps) {
  const [{ card }, search, preference] = await Promise.all([
    params,
    searchParams,
    readPreference(),
  ]);
  const parsed = parseResultParams(card, search, preference);
  if (parsed.kind === "not_found") notFound();
  // Only a CAD preference needs the rate before rendering: it decides the
  // currency and the prefilled amount. Otherwise the read streams to the
  // selector, so the shell never waits on it (critique S29-SCHEMA-1).
  const rate = preference === "cad" ? await todaysRate() : null;
  const currency = pageCurrency(parsed, preference, rate);
  // A CAD preference that fell back to USD says so once (AC-5): in the
  // panel's footer on a result, in the form's hint otherwise (S29-SPEC-2).
  const rateNotice =
    parsed.kind === "form" &&
    preference === "cad" &&
    rate === null &&
    currency === "usd";

  return (
    <div className="mm-app">
      <CurrencyProvider
        currency={currency}
        rate={preference === "cad" ? rate : todaysRate()}
        resultSwitch={parsed.kind === "ok"}
        rateNotice={rateNotice}
      >
        <ResultNavigationProvider>
          <NavBar active="evaluate" />
          <main className="mm-stage mm-result-page">
            <ResultField>
              {/* Not keyed: the form takes new URL values into unedited fields (ADV-8). */}
              <EntryForm
                initialCard={parsed.card}
                initialPrice={shownPrice(parsed, currency, rate)}
                initialError={parsed.kind === "form" && parsed.error}
                initialPrinting={
                  parsed.kind === "ok" ? (parsed.printing ?? "") : ""
                }
              />
              {parsed.kind === "ok" && (
                <ResultSlot>
                  <Suspense key={parsed.paramsKey} fallback={<SlotSkeleton />}>
                    <ResultPanel
                      query={{
                        card: parsed.card,
                        askingPriceCents: parsed.askingPriceCents,
                        finish: parsed.finish,
                        finishFromUrl: parsed.finishFromUrl,
                        printing: parsed.printing,
                        currency: {
                          price: parsed.priceCurrency,
                          display: parsed.displayCurrency,
                        },
                      }}
                      deps={pageEvaluationDeps}
                    />
                  </Suspense>
                </ResultSlot>
              )}
            </ResultField>
          </main>
        </ResultNavigationProvider>
      </CurrencyProvider>
    </div>
  );
}

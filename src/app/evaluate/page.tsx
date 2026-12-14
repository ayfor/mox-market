import type { Metadata } from "next";

import { CurrencyProvider } from "@/components/currency-provider";
import { EVALUATE_COPY } from "@/lib/copy/entry-points";
import { readPreference, todaysRate } from "../currency-rate";
import { EvaluatePageClient } from "./evaluate-client";
import "./evaluate.css";

export const metadata: Metadata = {
  title: EVALUATE_COPY.title,
  description: EVALUATE_COPY.description,
};

/**
 * S2.9: the preference is read before rendering, so the selector and the
 * price field's sign are right in the first HTML (no flash). Reading the
 * cookie makes the route dynamic (Risk 3). Only a CAD preference waits for
 * the stored rate, since CAD needs a usable one (AC-5), and then the field
 * says when it fell back to USD (critique S29-SPEC-2). For everyone else the
 * read streams to the selector and the page never waits on it (critique
 * S29-SCHEMA-1).
 */
export default async function EvaluatePage() {
  const preference = await readPreference();
  if (preference !== "cad") {
    return (
      <CurrencyProvider currency="usd" rate={todaysRate()}>
        <EvaluatePageClient />
      </CurrencyProvider>
    );
  }
  const rate = await todaysRate();
  return (
    <CurrencyProvider
      currency={rate !== null ? "cad" : "usd"}
      rate={rate}
      rateNotice={rate === null}
    >
      <EvaluatePageClient />
    </CurrencyProvider>
  );
}

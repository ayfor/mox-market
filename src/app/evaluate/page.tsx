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
 * S2.9: the preference and the stored rate are read before rendering, so the
 * selector and the price field's sign are right in the first HTML (no
 * flash); CAD only while a rate is usable. Reading the cookie makes the
 * route dynamic (Risk 3).
 */
export default async function EvaluatePage() {
  const [preference, rate] = await Promise.all([
    readPreference(),
    todaysRate(),
  ]);
  return (
    <CurrencyProvider
      currency={preference === "cad" && rate !== null ? "cad" : "usd"}
      rate={rate}
    >
      <EvaluatePageClient />
    </CurrencyProvider>
  );
}

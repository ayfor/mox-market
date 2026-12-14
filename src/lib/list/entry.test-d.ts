// S6.1 T1 (AC-1; S6.1d2): ListEntry's keys are exactly F6's sixteen.
import { expectTypeOf, test } from "vitest";
import type { ListEntry } from "./types";

type F6Field =
  | "printingId"
  | "cardName"
  | "setCode"
  | "setName"
  | "collectorNumber"
  | "requestedFinish"
  | "appliedFinish"
  | "askingPriceCents"
  | "typedAmountCents"
  | "typedCurrency"
  | "kind"
  | "confidence"
  | "deltaBp"
  | "marketPriceCents"
  | "evaluatedAt"
  | "href";

test("ListEntry has exactly F6's sixteen keys", () => {
  expectTypeOf<keyof ListEntry>().toEqualTypeOf<F6Field>();
});

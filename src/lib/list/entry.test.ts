// S6.1 T1 (AC-1; S6.1d2): the entry of a rendered evaluation is exactly
// F6's sixteen fields, money in integer cents, href S7.1's share URL.
import {
  BUY_EVALUATION,
  CAD_EVALUATION,
  INSUFFICIENT_EVALUATION,
  listEvaluation,
  MH2_12_ID,
} from "@/lib/__fixtures__/list-entries";
import { shareHref } from "@/lib/share-href";
import { describe, expect, test } from "vitest";
import { listEntryOf } from "./entry";

const F6_FIELDS = [
  "printingId",
  "cardName",
  "setCode",
  "setName",
  "collectorNumber",
  "requestedFinish",
  "appliedFinish",
  "askingPriceCents",
  "typedAmountCents",
  "typedCurrency",
  "kind",
  "confidence",
  "deltaBp",
  "marketPriceCents",
  "evaluatedAt",
  "href",
];

describe("listEntryOf (T1, AC-1)", () => {
  test("the buy evaluation of mh2 #12 at $33.40", () => {
    expect(listEntryOf(BUY_EVALUATION, "esper sentinel")).toStrictEqual({
      printingId: "f3537373-ef54-4578-9d05-6216420ee349",
      cardName: "Esper Sentinel",
      setCode: "mh2",
      setName: "Modern Horizons 2",
      collectorNumber: "12",
      requestedFinish: "normal",
      appliedFinish: "normal",
      askingPriceCents: 3340,
      typedAmountCents: 3340,
      typedCurrency: "usd",
      kind: "buy",
      confidence: "high",
      deltaBp: -2339,
      marketPriceCents: 4360,
      evaluatedAt: "2026-12-13T12:00:00.000Z",
      href: "/Esper%20Sentinel?price=33.40&cur=usd&finish=normal&printing=f3537373-ef54-4578-9d05-6216420ee349",
    });
  });

  test("exactly the sixteen F6 field names, no other", () => {
    expect(Object.keys(listEntryOf(BUY_EVALUATION)).sort()).toEqual(
      [...F6_FIELDS].sort(),
    );
    expect(F6_FIELDS).toHaveLength(16);
  });

  test("href is S7.1's shareHref of the evaluation", () => {
    for (const e of [BUY_EVALUATION, CAD_EVALUATION, INSUFFICIENT_EVALUATION]) {
      expect(listEntryOf(e, "x").href).toBe(shareHref(e, "x"));
    }
  });

  test("a CAD-typed evaluation keeps the engine's USD cents and the typed CAD amount", () => {
    const entry = listEntryOf(CAD_EVALUATION);
    expect(entry).toMatchObject({
      askingPriceCents: 7299,
      typedAmountCents: 10000,
      typedCurrency: "cad",
      kind: "wait",
    });
    expect(entry.href).toContain("price=100.00&cur=cad");
  });

  test("insufficient data: kind insufficient_data, null delta and market price", () => {
    expect(listEntryOf(INSUFFICIENT_EVALUATION)).toMatchObject({
      kind: "insufficient_data",
      deltaBp: null,
      marketPriceCents: null,
    });
  });

  test("a foil-requested fallback: requested foil, applied normal", () => {
    const e = listEvaluation({
      requestedFinish: "foil",
      appliedFinish: "normal",
    });
    expect(listEntryOf(e)).toMatchObject({
      requestedFinish: "foil",
      appliedFinish: "normal",
      printingId: MH2_12_ID,
    });
    expect(listEntryOf(e).href).toContain("finish=foil");
  });

  test("money fields are integers", () => {
    const entry = listEntryOf(CAD_EVALUATION);
    for (const key of [
      "askingPriceCents",
      "typedAmountCents",
      "deltaBp",
      "marketPriceCents",
    ] as const) {
      expect(Number.isSafeInteger(entry[key]), key).toBe(true);
    }
  });
});

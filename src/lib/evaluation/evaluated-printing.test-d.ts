// S0.7 T1 (AC-2; S0.7d1): EvaluatedPrinting declares every field of the
// fetched ScryfallCard that buildEvaluation returns as result.printing, with
// prices optional for the named-lookup fallback (S7.1d12). Narrowing the type
// again, or letting it drift from ScryfallCard, fails this file under both
// tsc and Vitest's typecheck project. T2 in build-evaluation.test.ts pins the
// runtime half: result.printing is the fetched object itself.
import type { ClassifiableCard } from "@/lib/recommendation/types";
import type { ScryfallCard, ScryfallPrices } from "@/types/scryfall";
import { describe, expectTypeOf, test } from "vitest";
import type { EvaluatedPrinting, Evaluation } from "./build-evaluation";

describe("EvaluatedPrinting is the fetched ScryfallCard (S0.7 T1)", () => {
  test("the ok arm's printing is EvaluatedPrinting", () => {
    expectTypeOf<
      Extract<Evaluation, { status: "ok" }>["printing"]
    >().toEqualTypeOf<EvaluatedPrinting>();
  });

  test("it has exactly ScryfallCard's keys", () => {
    expectTypeOf<keyof EvaluatedPrinting>().toEqualTypeOf<keyof ScryfallCard>();
  });

  test("every field but prices has ScryfallCard's type", () => {
    expectTypeOf<Omit<EvaluatedPrinting, "prices">>().toEqualTypeOf<
      Omit<ScryfallCard, "prices">
    >();
  });

  test("prices is optional: the named-lookup fallback has none", () => {
    expectTypeOf<EvaluatedPrinting["prices"]>().toEqualTypeOf<
      ScryfallPrices | undefined
    >();
  });

  test("a fetched ScryfallCard is an EvaluatedPrinting", () => {
    expectTypeOf<ScryfallCard>().toExtend<EvaluatedPrinting>();
  });

  test("classify accepts it: EvaluatedPrinting extends ClassifiableCard", () => {
    expectTypeOf<EvaluatedPrinting>().toExtend<ClassifiableCard>();
  });
});

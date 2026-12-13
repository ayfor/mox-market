// S5.1 T6's type half (AC-2; S5.1d7, S5.1d8): the client sends its query
// only. LogRequest has no market price, kind, confidence or category, so a
// client value can never reach the row; the row's cents and kinds come from
// the server's evaluation.
import type { EvaluationQuery } from "@/lib/evaluation/build-evaluation";
import { describe, expectTypeOf, test } from "vitest";
import type { LogRequest, LogResult, LogRow } from "./types";

describe("LogRequest (T6)", () => {
  test("is exactly the query: card, askingPriceCents, finish, finishFromUrl, printing", () => {
    expectTypeOf<keyof LogRequest>().toEqualTypeOf<
      "card" | "askingPriceCents" | "finish" | "finishFromUrl" | "printing"
    >();
    expectTypeOf<LogRequest>().toMatchTypeOf<EvaluationQuery>();
  });

  test("has no market, kind, confidence or category field", () => {
    expectTypeOf<LogRequest>().not.toHaveProperty("marketPriceCents");
    expectTypeOf<LogRequest>().not.toHaveProperty("kind");
    expectTypeOf<LogRequest>().not.toHaveProperty("confidence");
    expectTypeOf<LogRequest>().not.toHaveProperty("category");
    expectTypeOf<LogRequest>().not.toHaveProperty("rawKind");
  });

  test("LogResult carries only a row id or null", () => {
    expectTypeOf<LogResult>().toEqualTypeOf<{
      readonly rowId: string | null;
    }>();
  });

  test("LogRow's money columns are numbers (integer cents), never strings", () => {
    expectTypeOf<LogRow["askingPriceCents"]>().toEqualTypeOf<number>();
    expectTypeOf<LogRow["marketPriceCents"]>().toEqualTypeOf<number | null>();
  });
});

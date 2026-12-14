// S6.1 T20 (AC-10, AC-12; Deviation 5): the formatter moved to a
// client-safe module unchanged; tiles.ts and format.ts re-export the same
// functions.
import { formatCents as tilesFormatCents } from "@/lib/evaluation/tiles";
import { describe, expect, test } from "vitest";
import { formatMoney as formatFormatMoney } from "./format";
import { formatCents, formatMoney } from "./money";

describe("money.ts (T20)", () => {
  test("byte-identical output", () => {
    expect(formatCents(123450)).toBe("$1,234.50");
    expect(formatCents(-5)).toBe("−$0.05");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatMoney(10000, "cad")).toBe("CA$100.00");
    expect(formatMoney(-123450, "cad")).toBe("−CA$1,234.50");
    expect(formatMoney(7299, "usd")).toBe("$72.99");
  });

  test("tiles.ts and format.ts re-export the very functions", () => {
    expect(tilesFormatCents).toBe(formatCents);
    expect(formatFormatMoney).toBe(formatMoney);
  });
});

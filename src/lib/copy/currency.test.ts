// S2.9 (Deviation 1, S2.9d17): the currency copy module. Plain string
// literals only (client components import it), each template's
// placeholders exactly as copy-lock declares, and the sign and codes the
// selector and the fields show.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { CURRENCY_CODES, CURRENCY_COPY, CURRENCY_SIGNS } from "./currency";

describe("CURRENCY_COPY", () => {
  test("the label, the note and the reason", () => {
    expect(CURRENCY_COPY.label).toBe("Currency");
    expect(CURRENCY_COPY.unavailable).toBe(
      "CAD is unavailable: no current exchange rate.",
    );
    expect(CURRENCY_COPY.rateNote).toMatch(/Bank of Canada/);
  });

  test("rateNote has exactly the {date} and {rate} placeholders", () => {
    expect(CURRENCY_COPY.rateNote.match(/\{\w+\}/g)).toEqual([
      "{date}",
      "{rate}",
    ]);
  });

  test("the codes and the CAD sign", () => {
    expect(CURRENCY_CODES).toEqual({ usd: "USD", cad: "CAD" });
    expect(CURRENCY_SIGNS).toEqual({ cad: "CA$" });
  });

  test("every value is frozen", () => {
    expect(Object.isFrozen(CURRENCY_COPY)).toBe(true);
    expect(Object.isFrozen(CURRENCY_CODES)).toBe(true);
    expect(Object.isFrozen(CURRENCY_SIGNS)).toBe(true);
  });

  test("the module imports nothing, so client components may use it", () => {
    const source = readFileSync(path.join(__dirname, "currency.ts"), "utf8");
    expect(source).not.toMatch(/^import /m);
  });

  test("no em dash in any string (writing standard)", () => {
    const all = [
      ...Object.values(CURRENCY_COPY),
      ...Object.values(CURRENCY_CODES),
      ...Object.values(CURRENCY_SIGNS),
    ];
    for (const text of all) expect(text).not.toContain("—");
  });
});

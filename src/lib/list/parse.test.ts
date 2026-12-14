// S6.1 T3 (AC-6; S6.1d3; C4.23) and T2 (b) (AC-1; C4.01): every stored
// entry is validated; unknown keys are stripped; an unknown version or bad
// JSON reads as empty without throwing.
import {
  BUY_EVALUATION,
  BUY_EVALUATION_328,
  CAD_EVALUATION,
  entryFixture,
  INSUFFICIENT_EVALUATION,
  listEvaluation,
  storedList,
} from "@/lib/__fixtures__/list-entries";
import { describe, expect, test } from "vitest";
import { listEntryOf } from "./entry";
import { isResultHref, parseListEntry, parseListState } from "./parse";
import type { ListEntry } from "./types";

const VALID: ListEntry[] = [
  listEntryOf(BUY_EVALUATION, "esper sentinel"),
  listEntryOf(BUY_EVALUATION_328),
  listEntryOf(CAD_EVALUATION),
  listEntryOf(INSUFFICIENT_EVALUATION),
  listEntryOf(
    listEvaluation({ requestedFinish: "foil", appliedFinish: "normal" }),
  ),
];
const GOOD = VALID[0];

describe("parseListEntry (T3)", () => {
  test.each(VALID.map((e) => [e.href, e] as const))(
    "returns every T1 output unchanged: %s",
    (_href, entry) => {
      expect(parseListEntry(entry)).toStrictEqual(entry);
    },
  );

  test.each([null, 3, "x", [], true])("not an object (%j) → null", (value) => {
    expect(parseListEntry(value)).toBeNull();
  });

  test.each(Object.keys(GOOD))("missing %s → null", (key) => {
    const copy: Record<string, unknown> = { ...GOOD };
    delete copy[key];
    expect(parseListEntry(copy)).toBeNull();
  });

  test.each<[string, Record<string, unknown>]>([
    ["printingId upper case", { printingId: GOOD.printingId.toUpperCase() }],
    ["printingId not an id", { printingId: "abc" }],
    ["cardName empty", { cardName: "" }],
    ["cardName over 200", { cardName: "x".repeat(201) }],
    ["requestedFinish etched", { requestedFinish: "etched" }],
    ["appliedFinish gilded", { appliedFinish: "gilded" }],
    ["askingPriceCents 0", { askingPriceCents: 0, typedAmountCents: 0 }],
    ["askingPriceCents −1", { askingPriceCents: -1, typedAmountCents: -1 }],
    ["askingPriceCents 1.5", { askingPriceCents: 1.5, typedAmountCents: 1.5 }],
    [
      "askingPriceCents 10000001",
      { askingPriceCents: 10000001, typedAmountCents: 10000001 },
    ],
    ["askingPriceCents a string", { askingPriceCents: "3340" }],
    ["typedCurrency eur", { typedCurrency: "eur" }],
    ["usd typed amount ≠ asking", { typedAmountCents: 3341 }],
    ["kind great", { kind: "great" }],
    ["confidence certain", { confidence: "certain" }],
    ["deltaBp 1.5", { deltaBp: 1.5 }],
    ["marketPriceCents 0", { marketPriceCents: 0 }],
    ["marketPriceCents −5", { marketPriceCents: -5 }],
    ["evaluatedAt yesterday", { evaluatedAt: "yesterday" }],
    ["href another origin", { href: "https://evil.example/x" }],
    ["href protocol-relative", { href: "//evil.example" }],
    ["href backslash", { href: "/\\evil" }],
    ["href javascript", { href: "javascript:alert(1)" }],
    ["href the list page", { href: "/list" }],
    ["href the list page with a price", { href: "/list?price=5" }],
    ["href without a price", { href: "/Esper%20Sentinel?cur=usd" }],
    ["href two segments", { href: "/a/b?price=5" }],
  ])("%s → null", (_name, change) => {
    expect(parseListEntry({ ...GOOD, ...change })).toBeNull();
  });

  test("a capitalised /List path is a card's result URL (routes are case-sensitive)", () => {
    expect(isResultHref("/List?price=5")).toBe(true);
  });

  test("null deltaBp and marketPriceCents are kept (insufficient data)", () => {
    const entry = listEntryOf(INSUFFICIENT_EVALUATION);
    expect(parseListEntry(entry)).toStrictEqual(entry);
  });

  test("T2 (b): unknown keys, a log row id among them, are stripped (C4.01)", () => {
    const parsed = parseListEntry({
      ...GOOD,
      logRowId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      rowId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      extra: 1,
    });
    expect(parsed).toStrictEqual(GOOD);
    expect(parsed).not.toHaveProperty("logRowId");
    expect(parsed).not.toHaveProperty("rowId");
  });
});

describe("parseListState (T3)", () => {
  test("null raw: an empty, known list", () => {
    expect(parseListState(null)).toEqual({
      entries: [],
      dropped: 0,
      known: true,
    });
  });

  test("not JSON: empty and unknown, no throw", () => {
    expect(parseListState("not json")).toEqual({
      entries: [],
      dropped: 0,
      known: false,
    });
  });

  test.each([
    ['{"version":2,"entries":[]}'],
    [storedList([GOOD]).replace('"version":1', '"version":2')],
    ['{"entries":[]}'],
    ['{"version":1}'],
    ['{"version":1,"entries":{}}'],
    ["[]"],
    ["3"],
    ["null"],
  ])("an unknown shape (%s): empty and unknown, no throw", (raw) => {
    expect(parseListState(raw)).toEqual({
      entries: [],
      dropped: 0,
      known: false,
    });
  });

  test("3 valid and 2 invalid: 3 entries in order, 2 dropped", () => {
    const raw = storedList([
      VALID[0],
      { ...VALID[1], kind: "great" },
      VALID[1],
      "junk",
      VALID[2],
    ]);
    expect(parseListState(raw)).toEqual({
      entries: [VALID[0], VALID[1], VALID[2]],
      dropped: 2,
      known: true,
    });
  });

  test("a repeated tuple keeps the first and counts 1 dropped", () => {
    const later = { ...VALID[0], evaluatedAt: "2026-12-13T13:00:00.000Z" };
    expect(parseListState(storedList([VALID[0], later]))).toEqual({
      entries: [VALID[0]],
      dropped: 1,
      known: true,
    });
  });

  test("101 valid entries keep the first 100 and count 1 dropped", () => {
    const entries = Array.from({ length: 101 }, (_, i) => entryFixture(i));
    const parsed = parseListState(storedList(entries));
    expect(parsed.entries).toEqual(entries.slice(0, 100));
    expect(parsed.dropped).toBe(1);
  });
});

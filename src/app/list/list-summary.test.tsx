// S6.2 T7 and T11 (AC-1, AC-2, AC-5, AC-7; S6.2d9, S6.2d12): the summary
// panel on its own: a section labelled by an h2, one paragraph per ruled
// line, plain text, no live region, in the page's display currency.
import { CurrencyProvider } from "@/components/currency-provider";
import {
  CANONICAL,
  EQUAL_ONE_WAIT,
  MIXED,
  RATE_13700,
} from "@/lib/__fixtures__/list-summary";
import { aggregate } from "@/lib/list/aggregate";
import type { ListEntry } from "@/lib/list/types";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { ListSummary } from "./list-summary";

const linesOf = (container: HTMLElement) =>
  [...container.querySelectorAll(".mm-list-summary-line")].map(
    (p) => p.textContent,
  );
const panel = (entries: readonly ListEntry[]) => (
  <ListSummary summary={aggregate(entries)!} />
);

describe("the panel (T7)", () => {
  test("CANONICAL: a section labelled List summary and F6's three lines, in order", () => {
    const { container } = render(panel(CANONICAL));
    const section = screen.getByRole("region", { name: "List summary" });
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveClass("mm-list-summary");
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent("List summary");
    expect(section.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(linesOf(container)).toEqual([
      "5 Buy, 1 Fair, 2 Wait",
      "Asking $312.00 against $338.00 market, 7.7% below",
      "2 Wait cards are $26.00 over market",
    ]);
  });

  test("MIXED: the coverage line fourth", () => {
    const { container } = render(panel(MIXED));
    expect(linesOf(container)).toEqual([
      "3 Buy, 1 Fair, 2 Wait",
      "Asking $245.20 against $250.80 market, 2.2% below",
      "2 Wait cards are $26.00 over market",
      "6 of 8 cards priced",
    ]);
  });

  test("plain text: no badge class, no live region, no colour per kind", () => {
    const { container } = render(panel(CANONICAL));
    const section = container.querySelector("section")!;
    expect(section.querySelector("[class*='mm-rec-badge']")).toBeNull();
    for (const el of [section, ...section.querySelectorAll("*")]) {
      expect(el.getAttribute("role")).toBeNull();
      expect(el.hasAttribute("aria-live")).toBe(false);
      expect(el.hasAttribute("data-kind")).toBe(false);
      expect(el.hasAttribute("style")).toBe(false);
    }
  });
});

describe("currency (T11)", () => {
  test("CAD with a rate: each total converted once", () => {
    const { container } = render(
      <CurrencyProvider currency="cad" rate={RATE_13700}>
        {panel(CANONICAL)}
      </CurrencyProvider>,
    );
    expect(linesOf(container)).toEqual([
      "5 Buy, 1 Fair, 2 Wait",
      "Asking CA$427.44 against CA$463.06 market, 7.7% below",
      "2 Wait cards are CA$35.62 over market",
    ]);
  });

  test("EQUAL_ONE_WAIT in CAD reads equal", () => {
    const { container } = render(
      <CurrencyProvider currency="cad" rate={RATE_13700}>
        {panel(EQUAL_ONE_WAIT)}
      </CurrencyProvider>,
    );
    expect(linesOf(container)[1]).toBe("Asking CA$119.46, equal to market");
  });

  test("a CAD preference with no usable rate (a USD display, S2.9): the USD lines", () => {
    const { container } = render(
      <CurrencyProvider currency="usd" rate={null} rateNotice>
        {panel(CANONICAL)}
      </CurrencyProvider>,
    );
    expect(linesOf(container)[1]).toBe(
      "Asking $312.00 against $338.00 market, 7.7% below",
    );
  });

  test("CAD with the rate still streaming: the USD lines, then the CAD lines once it settles", async () => {
    let settle!: (rate: typeof RATE_13700 | null) => void;
    const rate = new Promise<typeof RATE_13700 | null>((r) => (settle = r));
    let container!: HTMLElement;
    // Mounted inside an async act, so React's retry after the ping is
    // flushed by the next act.
    await act(async () => {
      container = render(
        <CurrencyProvider currency="cad" rate={rate}>
          {panel(CANONICAL)}
        </CurrencyProvider>,
      ).container;
    });
    expect(linesOf(container)[1]).toBe(
      "Asking $312.00 against $338.00 market, 7.7% below",
    );
    await act(async () => {
      settle(RATE_13700);
    });
    expect(linesOf(container)[1]).toBe(
      "Asking CA$427.44 against CA$463.06 market, 7.7% below",
    );
  });

  test("CAD with the streamed rate settling to null: the USD lines", async () => {
    const rate = Promise.resolve(null);
    const { container } = render(
      <CurrencyProvider currency="cad" rate={rate}>
        {panel(CANONICAL)}
      </CurrencyProvider>,
    );
    await act(async () => {
      await rate;
    });
    expect(linesOf(container)[1]).toBe(
      "Asking $312.00 against $338.00 market, 7.7% below",
    );
  });
});

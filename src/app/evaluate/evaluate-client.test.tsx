// T7 (AC-3, AC-15): /evaluate's submit navigates to the same resultHref as
// the landing form, from the same fixture table: router.push inside the
// form's transition (the button aria-busy until the push settles), with the
// marker written first; the rejected table gives the same inline errors and
// no push. T7's scan half lives in src/lib/result-href.test.ts.
import {
  ENTRY_SUBMISSIONS,
  REJECTED_ENTRIES,
} from "@/lib/__fixtures__/entry-submissions";
import { EVALUATE_COPY, NAV_LABELS } from "@/lib/copy/entry-points";
import { FORM_LABELS, SET_PICKER_LABELS } from "@/lib/copy/result-labels";
import { submitMarkerKey } from "@/lib/entry-submit";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { EvaluatePageClient } from "./evaluate-client";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/**
 * A push that stays pending until the test ends. React 19 entangles every
 * transition with an unsettled async action, so a promise left hanging would
 * keep later tests' transitions pending; afterEach settles them all.
 */
const hanging: Array<() => void> = [];
const hang = () => new Promise<void>((resolve) => hanging.push(resolve));
afterEach(async () => {
  await act(async () => {
    for (const settle of hanging.splice(0)) settle();
  });
});

let events: string[] = [];
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  events = [];
  router.push.mockReset();
  router.push.mockImplementation((href: string) => {
    events.push(`push ${href}`);
  });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.sessionStorage.clear();
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    events.push(`mark ${key}`);
    setItem.call(this, key, value);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const cardInput = () => screen.getByRole("combobox", { name: "Card" });
const priceInput = () => screen.getByRole("textbox", { name: "Your price" });
const submit = () => screen.getByRole("button", { name: "Evaluate" });
const fill = (card: string, price: string) => {
  fireEvent.change(cardInput(), { target: { value: card } });
  fireEvent.change(priceInput(), { target: { value: price } });
};
const send = () => fireEvent.submit(submit().closest("form")!);

describe("/evaluate submits to resultHref (T7, AC-3, AC-15)", () => {
  test.each(ENTRY_SUBMISSIONS.map((row) => [row.card, row]))(
    "%j → one push to its href, the marker first",
    (_card, row) => {
      render(<EvaluatePageClient />);
      fill(row.card, row.price);
      send();
      expect(router.push).toHaveBeenCalledExactlyOnceWith(row.href);
      expect(events).toEqual([
        `mark ${submitMarkerKey(row.href)}`,
        `push ${row.href}`,
      ]);
    },
  );

  test("the push runs inside the form's transition: aria-busy until it settles", async () => {
    let settle: () => void = () => {};
    router.push.mockImplementation(
      () => new Promise<void>((resolve) => (settle = resolve)),
    );
    render(<EvaluatePageClient />);
    fill("Esper Sentinel", "74.99");
    await act(async () => {
      send();
    });
    expect(router.push).toHaveBeenCalledOnce();
    expect(submit()).toHaveAttribute("aria-busy", "true");
    await act(async () => {
      settle();
    });
    expect(submit()).not.toHaveAttribute("aria-busy");
  });

  test("a submit that supersedes a pending one removes its marker: only the newest key is left (ADV-5)", async () => {
    router.push.mockImplementation(hang);
    render(<EvaluatePageClient />);
    fill("Esper Sentinel", "74.99");
    await act(async () => {
      send();
    });
    fireEvent.change(cardInput(), { target: { value: "Esper Charm" } });
    await act(async () => {
      send();
    });
    const b = "/Esper%20Charm?price=74.99";
    expect(router.push).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenLastCalledWith(b);
    expect(Object.keys(window.sessionStorage)).toEqual([submitMarkerKey(b)]);
  });

  test("a removeItem that throws never blocks the newer push (ADV-5)", async () => {
    router.push.mockImplementation(hang);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    render(<EvaluatePageClient />);
    fill("Esper Sentinel", "74.99");
    await act(async () => {
      send();
    });
    fireEvent.change(priceInput(), { target: { value: "75" } });
    await act(async () => {
      send();
    });
    expect(router.push).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenLastCalledWith("/Esper%20Sentinel?price=75");
  });

  test("a lone surrogate in the card with a valid price: the form stays rendered and a submit shows the card message (ADV-2)", () => {
    render(<EvaluatePageClient />);
    fill("Esper\uD800", "5");
    expect(submit().closest("form")).toBeInTheDocument();
    expect(submit()).toBeEnabled();
    send();
    expect(screen.getByText(UI_COPY.cardNotFound)).toHaveAttribute(
      "role",
      "alert",
    );
    expect(router.push).not.toHaveBeenCalled();
    expect(events).toEqual([]);
    expect(window.sessionStorage.length).toBe(0);
  });

  test.each(
    REJECTED_ENTRIES.filter((r) => r.status !== "empty").map((r) => [
      r.name,
      r,
    ]),
  )("%s → the same inline error as the landing form, no push", (_name, row) => {
    render(<EvaluatePageClient />);
    fill(row.card, row.price);
    send();
    const message =
      row.status === "bad_card"
        ? UI_COPY.cardNotFound
        : UI_COPY.validationError;
    expect(screen.getByText(message)).toHaveAttribute("role", "alert");
    expect(router.push).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  test.each(
    REJECTED_ENTRIES.filter((r) => r.status === "empty").map((r) => [
      r.name,
      r,
    ]),
  )("%s → submit disabled with the helper, no push", (_name, row) => {
    render(<EvaluatePageClient />);
    fill(row.card, row.price);
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveAccessibleDescription(UI_COPY.submitHelper);
    send();
    expect(router.push).not.toHaveBeenCalled();
  });
});

// S2.5 T6 (AC-5): Evaluate A is CSS only. The page is the top bar, then the
// hero, then the form, with unchanged strings; the form's fields are card,
// Set, price, then the button, the order they stack in below 768 px.
describe("Evaluate A (S2.5 T6, AC-5)", () => {
  test("the hero strings are EVALUATE_COPY's and the labels FORM_LABELS'", () => {
    const { container } = render(<EvaluatePageClient />);
    expect(container.querySelector(".mm-hero-eyebrow")?.textContent).toBe(
      EVALUATE_COPY.eyebrow,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      EVALUATE_COPY.headline,
    );
    expect(container.querySelector(".mm-hero-subhead")?.textContent).toBe(
      EVALUATE_COPY.description,
    );
    expect(EVALUATE_COPY).toStrictEqual({
      title: "Evaluate",
      eyebrow: "Evaluate",
      headline: "Evaluate a card.",
      description:
        "Enter a card and a price. We'll tell you whether it's a deal.",
    });
    const labels = [...container.querySelectorAll(".mm-field-label")].map(
      (l) => l.textContent,
    );
    // S2.12 AC-3: card, price, then Set.
    expect(labels).toEqual([
      FORM_LABELS.card,
      FORM_LABELS.price,
      SET_PICKER_LABELS.label,
    ]);
  });

  test("top bar, hero, form in DOM order; the fields stack card, price, Set, button (S2.12 T7)", () => {
    const { container } = render(<EvaluatePageClient />);
    const nav = container.querySelector("nav.mm-nav")!;
    const hero = container.querySelector(".mm-hero")!;
    const form = container.querySelector("form.mm-form-panel")!;
    expect(
      nav.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      hero.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: NAV_LABELS.menu }),
    ).toBeInTheDocument();
    const fields = [...form.querySelectorAll(".mm-form-row > .mm-field")].map(
      (f) =>
        [...f.classList].find((c) => c.startsWith("mm-field--")) ?? "mm-field",
    );
    expect(fields).toEqual([
      "mm-field--grow",
      "mm-field--price",
      "mm-field--set",
      "mm-field--btn",
    ]);
  });
});

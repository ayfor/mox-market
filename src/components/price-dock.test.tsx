// S2.5 T11 (AC-10, S2.5d9): the result page's price dock. One field labelled
// "Your price" (prefilled with the URL's price, normalised) and Evaluate. A
// valid new price pushes the query-only href for the evaluated printing and
// requested finish once, after writing the submit marker under the key the
// landing page reads; an invalid one shows the validation string and pushes
// nothing; the URL's own price pushes nothing. A dock submit returns focus
// to the dock's Evaluate button on the page it lands on.
import { MH2_12_ID } from "@/lib/__fixtures__/esper-sentinel-prints";
import { FORM_LABELS } from "@/lib/copy/result-labels";
import { consumerMarkerKey } from "@/lib/entry-submit";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CurrencyProvider } from "./currency-provider";
import { PriceDock } from "./price-dock";
import { ResultNavigationProvider } from "./result-navigation";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
const url = vi.hoisted(() => ({ search: "price=74.99" }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(url.search),
}));

const PATH = "/Esper%20Sentinel";
const KEEP_SCROLL = { scroll: false };

beforeEach(() => {
  for (const fn of Object.values(router)) fn.mockReset();
  url.search = "price=74.99";
  window.history.replaceState(null, "", `${PATH}?${url.search}`);
  window.sessionStorage.clear();
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

function renderDock(key = "a") {
  return render(
    <ResultNavigationProvider>
      <PriceDock key={key} printing={MH2_12_ID} finish="normal" />
    </ResultNavigationProvider>,
  );
}

const input = () => screen.getByLabelText(FORM_LABELS.price);
const submitButton = () =>
  screen.getByRole("button", { name: FORM_LABELS.submit });
const markers = () =>
  Array.from({ length: window.sessionStorage.length }, (_, i) =>
    window.sessionStorage.key(i),
  ).filter((k) => k?.startsWith("mm:submit:"));

async function submitWith(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  await act(async () => {
    fireEvent.click(submitButton());
  });
}

describe("the price dock (S2.5 T11, AC-10)", () => {
  test('an input labelled "Your price" with inputmode decimal, prefilled from ?price=74.99', () => {
    renderDock();
    expect(input()).toHaveAttribute("inputmode", "decimal");
    expect(input()).toHaveAttribute("type", "text");
    expect(input()).toHaveValue("74.99");
    expect(submitButton()).toHaveAttribute("type", "submit");
  });

  test('a "$" after the field, aria-hidden, outside its value; the label still names it (Josh, 2026-12-13)', () => {
    renderDock();
    const sign = input().parentElement!.querySelector(".mm-currency-prefix")!;
    expect(input().parentElement).toHaveClass("mm-price-dock-currency");
    expect(sign).toHaveTextContent(/^\$$/);
    expect(sign).toHaveAttribute("aria-hidden", "true");
    expect(input()).toHaveValue("74.99");
    expect(input()).toHaveAccessibleName(FORM_LABELS.price);
  });

  test('a typed "$" is dropped from the field, not doubled', () => {
    renderDock();
    fireEvent.change(input(), { target: { value: "$80" } });
    expect(input()).toHaveValue("80");
  });

  test("prefilled normalised from ?price=%2474.99", () => {
    url.search = "price=%2474.99";
    renderDock();
    expect(input()).toHaveValue("74.99");
  });

  test('submitting "80" pushes exactly the new query once and writes the marker under the landing key', async () => {
    renderDock();
    await submitWith("80");
    const href = `?price=80&finish=normal&printing=${MH2_12_ID}`;
    expect(router.push).toHaveBeenCalledExactlyOnceWith(href, KEEP_SCROLL);
    expect(markers()).toEqual([`mm:submit:${PATH}${href}`]);
    // The key the result page reads once the browser is at href.
    expect(consumerMarkerKey({ pathname: PATH, search: href })).toBe(
      `mm:submit:${PATH}${href}`,
    );
  });

  test('"$1,234.50" pushes the normalised price=1234.50', async () => {
    renderDock();
    await submitWith("$1,234.50");
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      `?price=1234.50&finish=normal&printing=${MH2_12_ID}`,
      KEEP_SCROLL,
    );
  });

  test.each(["abc", "0", "100000.01", "74,99", ""])(
    "%j shows the validation string under the field, pushes nothing and writes no marker",
    async (text) => {
      renderDock();
      await submitWith(text);
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(UI_COPY.validationError);
      expect(input()).toHaveAttribute("aria-invalid", "true");
      expect(input()).toHaveAttribute("aria-describedby", alert.id);
      expect(router.push).not.toHaveBeenCalled();
      expect(markers()).toEqual([]);
    },
  );

  test('the URL\'s own price ("74.99", or "$74.99") pushes nothing', async () => {
    renderDock();
    await submitWith("74.99");
    await submitWith("$74.99");
    expect(router.push).not.toHaveBeenCalled();
    expect(markers()).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("typing after an error clears it", async () => {
    renderDock();
    await submitWith("abc");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.change(input(), { target: { value: "8" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(input()).not.toHaveAttribute("aria-invalid");
    expect(input()).not.toHaveAttribute("aria-describedby");
  });

  test("remounted under a new key after a switch, it shows the new URL price, not an unsubmitted edit", () => {
    const { rerender } = renderDock("a");
    fireEvent.change(input(), { target: { value: "99" } });
    url.search = `price=60&finish=foil&printing=${MH2_12_ID}`;
    rerender(
      <ResultNavigationProvider>
        <PriceDock key="b" printing={MH2_12_ID} finish="foil" />
      </ResultNavigationProvider>,
    );
    expect(input()).toHaveValue("60");
  });

  test("on the page a dock submit lands on, focus is on the dock's Evaluate button, not the field", async () => {
    let settle: () => void = () => {};
    router.push.mockImplementation(
      () => new Promise<void>((resolve) => (settle = resolve)),
    );
    // One provider for both pages, as on the result route.
    const { rerender } = render(
      <ResultNavigationProvider>
        <PriceDock key="a" printing={MH2_12_ID} finish="normal" />
      </ResultNavigationProvider>,
    );
    await submitWith("80");
    url.search = `price=80&finish=normal&printing=${MH2_12_ID}`;
    rerender(
      <ResultNavigationProvider>
        <PriceDock key="b" printing={MH2_12_ID} finish="normal" />
      </ResultNavigationProvider>,
    );
    await act(async () => settle());
    expect(document.activeElement).toBe(submitButton());
    expect(document.activeElement).not.toBe(input());
  });

  test("a later mount on another URL takes no focus (the request is spent or never matches)", () => {
    url.search = "price=10";
    renderDock();
    expect(document.activeElement).toBe(document.body);
  });
});

// S2.9 T11 (AC-2, AC-4; S2.9d9): the dock in CAD.
describe("the dock in CAD (S2.9 T11)", () => {
  const RATE = { rateE4: 14371, date: "2026-12-11" };
  const renderCadDock = (shownPrice?: string) =>
    render(
      <CurrencyProvider currency="cad" rate={RATE} resultSwitch>
        <ResultNavigationProvider>
          <PriceDock
            printing={MH2_12_ID}
            finish="normal"
            shownPrice={shownPrice}
          />
        </ResultNavigationProvider>
      </CurrencyProvider>,
    );

  test('on ?price=100&cur=cad it starts at "100" with "CA$", and an unchanged submit does not navigate', async () => {
    url.search = "price=100&cur=cad";
    renderCadDock();
    expect(input()).toHaveValue("100");
    expect(
      input().parentElement!.querySelector(".mm-currency-prefix"),
    ).toHaveTextContent(/^CA\$$/);
    await submitWith("100");
    await submitWith("CA$100");
    expect(router.push).not.toHaveBeenCalled();
    expect(markers()).toEqual([]);
  });

  test("a new CAD price writes cur=cad", async () => {
    url.search = "price=100&cur=cad";
    renderCadDock();
    await submitWith("120");
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      `?price=120&cur=cad&finish=normal&printing=${MH2_12_ID}`,
      KEEP_SCROLL,
    );
  });

  test("a link without cur shown in CAD: the dock shows the converted amount, and unchanged does not navigate", async () => {
    url.search = "price=74.99";
    renderCadDock("107.77");
    expect(input()).toHaveValue("107.77");
    await submitWith("107.77");
    expect(router.push).not.toHaveBeenCalled();
  });

  test("a USD provider renders today's markup", () => {
    const html = (el: HTMLElement) =>
      el.innerHTML.replace(/_r_[0-9a-z]+_/g, "_r_");
    const bare = renderDock();
    const before = html(bare.container);
    bare.unmount();
    const usd = render(
      <CurrencyProvider currency="usd" rate={RATE}>
        <ResultNavigationProvider>
          <PriceDock printing={MH2_12_ID} finish="normal" />
        </ResultNavigationProvider>
      </CurrencyProvider>,
    );
    expect(html(usd.container)).toBe(before);
  });
});

// S2.9 T18's component half (AC-1, no flash; S2.9d13, S2.9d16): the server
// HTML for a CAD preference already carries "CA$" and the selector's "CAD",
// and hydrating it under the same currency logs nothing. Plus the provider's
// contract: USD with no selector outside it; a new server value wins.
import { act, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CurrencyPrefix } from "./currency-prefix";
import { CurrencyProvider, useCurrency } from "./currency-provider";
import { CurrencySelect, CurrencyToggles } from "./currency-select";
import { ResultNavigationProvider } from "./result-navigation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams("price=100&cur=cad"),
}));

const RATE = { rateE4: 14371, date: "2026-12-11" };

afterEach(() => {
  vi.restoreAllMocks();
});

function Tree({ currency }: { currency: "usd" | "cad" }) {
  return (
    <CurrencyProvider currency={currency} rate={RATE} resultSwitch>
      <ResultNavigationProvider>
        <header>
          <CurrencySelect />
          <CurrencyToggles />
        </header>
        <CurrencyPrefix>
          <input aria-label="Your price" defaultValue="100" />
        </CurrencyPrefix>
      </ResultNavigationProvider>
    </CurrencyProvider>
  );
}

describe("no flash (S2.9 T18, component half)", () => {
  test('the server HTML for CAD has "CA$" in the field and "CAD" on the selector', () => {
    const html = renderToString(<Tree currency="cad" />);
    expect(html).toMatch(/class="mm-currency-prefix"[^>]*>CA\$</);
    expect(html).toMatch(/class="mm-currency-value">CAD</);
    expect(html).toContain('data-currency="cad"');
  });

  test("hydrateRoot of that HTML under the same currency logs nothing", async () => {
    const html = renderToString(<Tree currency="cad" />);
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverable: unknown[] = [];
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, <Tree currency="cad" />, {
        onRecoverableError: (error) => recoverable.push(error),
      });
    });
    expect(errors).not.toHaveBeenCalled();
    expect(recoverable).toEqual([]);
    expect(container.querySelector(".mm-currency-prefix")?.textContent).toBe(
      "CA$",
    );
    act(() => root.unmount());
    container.remove();
  });
});

describe("the provider's contract", () => {
  function Shown() {
    const { currency, selectable, rate } = useCurrency();
    return (
      <output aria-label="ctx">{`${currency}|${selectable}|${rate !== null && "rateE4" in rate ? rate.rateE4 : "none"}`}</output>
    );
  }

  test("outside a provider: USD, no rate, not selectable", () => {
    render(<Shown />);
    expect(screen.getByRole("status", { name: "ctx" })).toHaveTextContent(
      "usd|false|none",
    );
  });

  test("a new server value replaces the local choice", () => {
    const { rerender } = render(
      <CurrencyProvider currency="usd" rate={RATE}>
        <Shown />
      </CurrencyProvider>,
    );
    expect(screen.getByRole("status", { name: "ctx" })).toHaveTextContent(
      "usd|true|14371",
    );
    rerender(
      <CurrencyProvider currency="cad" rate={RATE}>
        <Shown />
      </CurrencyProvider>,
    );
    expect(screen.getByRole("status", { name: "ctx" })).toHaveTextContent(
      "cad|true|14371",
    );
  });
});

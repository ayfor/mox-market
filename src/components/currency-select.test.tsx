// S2.9 T12 (AC-1; S2.9d13 to S2.9d15): the currency selector. A Listbox
// named "Currency" from 768 px and a sheet group of two toggles below it;
// CAD disabled with its reason when there is no rate; a change writes exactly
// the preference cookie, then navigates with currencyHref's output on a
// result page (no submit marker) or changes the context in place elsewhere.
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { currencyHref } from "@/lib/currency/href";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CurrencyProvider, useCurrency } from "./currency-provider";
import {
  CurrencySelect,
  CurrencyToggles,
  preferenceCookie,
} from "./currency-select";
import { ResultNavigationProvider } from "./result-navigation";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
const url = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(url.search),
}));

const RATE = { rateE4: 14371, date: "2026-12-11" };
const ID = "f8b6c532-b837-42b6-9ed2-0231d0779626";
let cookies: string[] = [];

beforeEach(() => {
  for (const fn of Object.values(router)) fn.mockReset();
  url.search = "";
  cookies = [];
  window.sessionStorage.clear();
  vi.spyOn(Document.prototype, "cookie", "set").mockImplementation(
    (value: string) => {
      cookies.push(value);
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Shows the context's currency, so an in-place change is visible. */
function Shown() {
  return <output data-testid="shown">{useCurrency().currency}</output>;
}

function renderSelect({
  currency = "usd" as "usd" | "cad",
  rate = RATE as typeof RATE | null,
  resultSwitch = false,
} = {}) {
  return render(
    <CurrencyProvider
      currency={currency}
      rate={rate}
      resultSwitch={resultSwitch}
    >
      <ResultNavigationProvider>
        <CurrencySelect />
        <CurrencyToggles />
        <Shown />
      </ResultNavigationProvider>
    </CurrencyProvider>,
  );
}

const button = () => screen.getByRole("button", { name: /^Currency/ });
const key = (k: string) =>
  act(async () => {
    fireEvent.keyDown(document.activeElement!, { key: k });
  });
/** Enter on the button: the browser's native click, which jsdom does not synthesise. */
const enterOnButton = async () => {
  button().focus();
  await key("Enter");
  await act(async () => {
    fireEvent.click(button());
  });
};
const toggle = (name: "USD" | "CAD") =>
  screen
    .getAllByRole("button", { name })
    .find((b) => b.classList.contains("mm-currency-toggle"))!;
const markers = () =>
  Array.from({ length: window.sessionStorage.length }, (_, i) =>
    window.sessionStorage.key(i),
  ).filter((k) => k?.startsWith("mm:submit:"));

describe("the Listbox (T12)", () => {
  test('is labelled "Currency", shows the value\'s code, and offers USD and CAD', async () => {
    renderSelect();
    const label = screen.getByText(CURRENCY_COPY.label, {
      selector: "label",
    });
    expect(button().getAttribute("aria-labelledby")?.split(" ")[0]).toBe(
      label.id,
    );
    expect(button()).toHaveTextContent("USD");
    await enterOnButton();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "USD",
      "CAD",
    ]);
  });

  test("shows CAD when the provider is CAD", () => {
    renderSelect({ currency: "cad" });
    expect(button()).toHaveTextContent("CAD");
  });

  test("with no rate CAD is aria-disabled and described by its reason", async () => {
    renderSelect({ rate: null });
    await enterOnButton();
    const cad = screen.getByRole("option", { name: /^CAD/ });
    expect(cad).toHaveAttribute("aria-disabled", "true");
    expect(cad).toHaveAccessibleDescription(CURRENCY_COPY.unavailable);
    expect(CURRENCY_COPY.unavailable).toBe(
      "CAD is unavailable: no current exchange rate.",
    );
  });

  test("keyboard: Enter opens, ArrowDown and Enter choose CAD; Escape closes without change", async () => {
    renderSelect();
    await enterOnButton();
    await key("Escape");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByTestId("shown")).toHaveTextContent("usd");
    expect(cookies).toEqual([]);
    await enterOnButton();
    await key("ArrowDown");
    await key("Enter");
    expect(screen.getByTestId("shown")).toHaveTextContent("cad");
    expect(button()).toHaveTextContent("CAD");
  });
});

describe("the sheet toggles (T12)", () => {
  test("a group headed Currency with two buttons and aria-pressed on the value", () => {
    renderSelect();
    const group = screen.getByRole("group", { name: CURRENCY_COPY.label });
    expect(group).toBeInTheDocument();
    expect(toggle("USD")).toHaveAttribute("aria-pressed", "true");
    expect(toggle("CAD")).toHaveAttribute("aria-pressed", "false");
    expect(toggle("CAD")).toHaveAttribute("type", "button");
  });

  test("with no rate CAD is disabled and carries the reason", () => {
    renderSelect({ rate: null });
    expect(toggle("CAD")).toBeDisabled();
    expect(toggle("CAD")).toHaveAccessibleDescription(
      CURRENCY_COPY.unavailable,
    );
    fireEvent.click(toggle("CAD"));
    expect(cookies).toEqual([]);
  });
});

describe("a change (T12)", () => {
  test("writes exactly the preference cookie and nothing else", () => {
    renderSelect();
    fireEvent.click(toggle("CAD"));
    expect(cookies).toEqual([
      "mm_currency=cad; Path=/; Max-Age=31536000; SameSite=Lax",
    ]);
    expect(preferenceCookie("cad", true)).toBe(
      "mm_currency=cad; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
    );
  });

  test("choosing the current value writes nothing", () => {
    renderSelect();
    fireEvent.click(toggle("USD"));
    expect(cookies).toEqual([]);
    expect(router.push).not.toHaveBeenCalled();
  });

  test("on a result page it navigates with currencyHref's output and writes no submit marker", async () => {
    url.search = `price=100&cur=cad&finish=foil&printing=${ID}`;
    renderSelect({ currency: "cad", resultSwitch: true });
    await act(async () => {
      fireEvent.click(toggle("USD"));
    });
    const expected = currencyHref(
      new URLSearchParams(url.search),
      "usd",
      RATE.rateE4,
    );
    expect(expected).toBe(`?price=69.58&cur=usd&finish=foil&printing=${ID}`);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(expected, {
      scroll: false,
    });
    expect(markers()).toEqual([]);
  });

  test("elsewhere it updates the context and does not navigate", () => {
    renderSelect();
    fireEvent.click(toggle("CAD"));
    expect(screen.getByTestId("shown")).toHaveTextContent("cad");
    expect(router.push).not.toHaveBeenCalled();
  });

  test("outside a provider neither presentation renders", () => {
    const { container } = render(
      <ResultNavigationProvider>
        <CurrencySelect />
        <CurrencyToggles />
      </ResultNavigationProvider>,
    );
    expect(container.innerHTML).toBe("");
  });
});

// The CSS half is T17 (currency-select-css.test.ts).
test("no literal colour in the component", () => {
  const tsx = readFileSync(path.join(__dirname, "currency-select.tsx"), "utf8");
  expect(tsx).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(|style=/i);
});

// T18 (AC-9; C1.52), T17's form half (AC-8) and T28's form half (AC-20):
// the entry form validates before any navigation and pushes once.
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CurrencyProvider } from "./currency-provider";
import { EntryForm } from "./entry-form";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  router.push.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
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

describe("empty fields (T18, AC-9)", () => {
  test.each([
    ["both empty", "", ""],
    ["an empty card", "", "74.99"],
    ["an empty price", "Esper Sentinel", ""],
    ["a whitespace-only card", "   ", "74.99"],
    ["a whitespace-only price", "Esper Sentinel", "  "],
  ])("%s → submit disabled, the helper tied to it", (_name, card, price) => {
    render(<EntryForm />);
    fill(card, price);
    expect(submit()).toBeDisabled();
    const helper = screen.getByText(UI_COPY.submitHelper);
    expect(submit()).toHaveAttribute("aria-describedby", helper.id);
    expect(submit()).toHaveAccessibleDescription(UI_COPY.submitHelper);
    send();
    expect(router.push).not.toHaveBeenCalled();
  });

  test("both filled → submit enabled, no helper", () => {
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    expect(submit()).toBeEnabled();
    expect(screen.queryByText(UI_COPY.submitHelper)).toBeNull();
    expect(submit()).not.toHaveAttribute("aria-describedby");
  });
});

describe("invalid prices (T18, AC-9)", () => {
  test.each(["100000.01", "74.999", "1e3", "0", "abc", "-5"])(
    "%j → the inline validation error with aria-invalid, no navigation",
    (price) => {
      render(<EntryForm />);
      fill("Esper Sentinel", price);
      send();
      const error = screen.getByText(UI_COPY.validationError);
      expect(error).toHaveAttribute("role", "alert");
      expect(priceInput()).toHaveAttribute("aria-invalid", "true");
      expect(priceInput()).toHaveAccessibleDescription(UI_COPY.validationError);
      expect(router.push).toHaveBeenCalledTimes(0);
    },
  );

  test("editing the price clears the error", () => {
    render(<EntryForm />);
    fill("Esper Sentinel", "74.999");
    send();
    expect(screen.getByText(UI_COPY.validationError)).toBeInTheDocument();
    fireEvent.change(priceInput(), { target: { value: "74.99" } });
    expect(screen.queryByText(UI_COPY.validationError)).toBeNull();
    expect(priceInput()).toHaveAttribute("aria-invalid", "false");
  });

  test("a server-side error (initialError) shows prefilled until the price is edited", () => {
    render(
      <EntryForm
        initialCard="Esper Sentinel"
        initialPrice="74.999"
        initialError
      />,
    );
    expect(cardInput()).toHaveValue("Esper Sentinel");
    expect(priceInput()).toHaveValue("74.999");
    expect(screen.getByText(UI_COPY.validationError)).toBeInTheDocument();
    fireEvent.change(priceInput(), { target: { value: "74.99" } });
    expect(screen.queryByText(UI_COPY.validationError)).toBeNull();
  });
});

describe("a valid submit (T18, AC-9)", () => {
  test('"$74.99" with "Esper Sentinel" → exactly one push to /Esper%20Sentinel?price=74.99', () => {
    render(<EntryForm />);
    fill("Esper Sentinel", "$74.99");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=74.99",
    );
    expect(screen.queryByText(UI_COPY.validationError)).toBeNull();
  });

  test("the card is trimmed and encoded; the price normalised", () => {
    render(<EntryForm />);
    fill("  Fire // Ice ", " 1,234.50 ");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Fire%20%2F%2F%20Ice?price=1234.50",
    );
  });

  test("the same query again while pending pushes nothing", async () => {
    router.push.mockImplementation(() => new Promise(() => {}));
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    await act(async () => {
      send();
    });
    await act(async () => {
      send();
    });
    expect(router.push).toHaveBeenCalledOnce();
  });

  test("the card input has maxLength 141", () => {
    render(<EntryForm />);
    expect(cardInput()).toHaveAttribute("maxLength", "141");
  });
});

describe('the price field keeps a "$" (Josh, 2026-12-13)', () => {
  const sign = () =>
    priceInput().parentElement!.querySelector(".mm-currency-prefix")!;

  test('a "$" after the input, aria-hidden; the label still names the field', () => {
    render(<EntryForm />);
    expect(priceInput().parentElement).toHaveClass("mm-price-field");
    expect(sign()).toHaveTextContent(/^\$$/);
    expect(sign()).toHaveAttribute("aria-hidden", "true");
    expect(priceInput()).toHaveAccessibleName("Your price");
  });

  test('a typed "$" is dropped from the field: "$74.99" shows "74.99" and pushes price=74.99', () => {
    render(<EntryForm />);
    fill("Esper Sentinel", "$74.99");
    expect(priceInput()).toHaveValue("74.99");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=74.99",
    );
  });

  test('typing keeps the sign out of the value: "74.99" pushes price=74.99', () => {
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    expect(priceInput()).toHaveValue("74.99");
    expect(sign()).toHaveTextContent(/^\$$/);
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=74.99",
    );
  });
});

describe("autocomplete down (T28, AC-20)", () => {
  test("on a 502 the typed text stays and free-text submit pushes it", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "upstream" }), {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      }),
    );
    render(<EntryForm />);
    fill("esper sentinel", "74.99");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(cardInput()).toHaveValue("esper sentinel");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/esper%20sentinel?price=74.99",
    );
  });
});

describe("decimal commas (ADV-3)", () => {
  test.each(["74,99", "0,50", "1,5"])(
    "%j → the validation error, no navigation",
    (price) => {
      render(<EntryForm />);
      fill("Esper Sentinel", price);
      send();
      expect(screen.getByText(UI_COPY.validationError)).toBeInTheDocument();
      expect(router.push).toHaveBeenCalledTimes(0);
    },
  );

  test('"1,000" is a thousands separator → /…?price=1000', () => {
    render(<EntryForm />);
    fill("Esper Sentinel", "1,000");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=1000",
    );
  });
});

describe("the server's card guard runs before navigating (ADV-6)", () => {
  test.each([
    ["..", ".."],
    [".", "."],
    ["a padded dot segment", " .. "],
    ["a tab", "Esper\tSentinel"],
    ["NEL (U+0085)", "Esper\u0085Sentinel"],
  ])("%s → the inline card error, no navigation", (_name, card) => {
    render(<EntryForm />);
    fill(card, "5");
    send();
    const error = screen.getByText(UI_COPY.cardNotFound);
    expect(error).toHaveAttribute("role", "alert");
    expect(cardInput()).toHaveAttribute("aria-invalid", "true");
    expect(cardInput()).toHaveAttribute("aria-errormessage", error.id);
    expect(router.push).toHaveBeenCalledTimes(0);
  });

  test("editing the card clears its error; three dots are a name, not a segment", () => {
    render(<EntryForm />);
    fill("..", "5");
    send();
    expect(screen.getByText(UI_COPY.cardNotFound)).toBeInTheDocument();
    fireEvent.change(cardInput(), { target: { value: "..." } });
    expect(screen.queryByText(UI_COPY.cardNotFound)).toBeNull();
    expect(cardInput()).not.toHaveAttribute("aria-invalid");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/...?price=5");
  });
});

describe("keyboard free text through the form (ADV-2, AC-20)", () => {
  // While the list is open Headless UI marks the rest of the form
  // aria-hidden, the field label included, so the input is found by role.
  const combobox = () => screen.getByRole("combobox");
  const typeCard = async (text: string) => {
    fireEvent.change(combobox(), { target: { value: text } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  };

  const withSuggestions = async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(
      Response.json({ data: ["Bolt Bend", "Lightning Bolt"] }),
    );
    render(<EntryForm />);
    fireEvent.change(priceInput(), { target: { value: "1" } });
    await typeCard("Bolt");
    // The suggestions only, none of them the typed text (PO9B-kBupXLo).
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Bolt Bend",
      "Lightning Bolt",
    ]);
  };

  test("with suggestions, Tab keeps the typed card", async () => {
    await withSuggestions();
    fireEvent.keyDown(combobox(), { key: "Tab" });
    expect(combobox()).toHaveValue("Bolt");
    expect(router.push).not.toHaveBeenCalled();
  });

  test("with suggestions, Enter keeps the typed card and pushes it once", async () => {
    await withSuggestions();
    await act(async () => {
      fireEvent.keyDown(combobox(), { key: "Enter" });
    });
    expect(combobox()).toHaveValue("Bolt");
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/Bolt?price=1");
  });

  test("with suggestions, ArrowDown then Enter fills the first suggestion without pushing", async () => {
    await withSuggestions();
    fireEvent.keyDown(combobox(), { key: "ArrowDown" });
    await act(async () => {
      fireEvent.keyDown(combobox(), { key: "Enter" });
    });
    expect(combobox()).toHaveValue("Bolt Bend");
    expect(router.push).not.toHaveBeenCalled();
  });

  test("with the route down (502), the first Enter pushes the typed card", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "upstream" }), { status: 502 }),
    );
    render(<EntryForm />);
    fireEvent.change(priceInput(), { target: { value: "74.99" } });
    await typeCard("esper sentinel");
    await act(async () => {
      fireEvent.keyDown(combobox(), { key: "Enter" });
    });
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/esper%20sentinel?price=74.99",
    );
  });
});

describe("the optional Set picker (UI patch 2026-10-30)", () => {
  const MH2 = {
    id: "f3537373-ef54-4578-9d05-6216420ee349",
    setName: "Modern Horizons 2",
    setCode: "MH2",
    collectorNumber: "12",
    label: "Modern Horizons 2 (MH2) · #12",
  };
  const setButton = () => screen.getByRole("button", { name: /^Set/ });
  const enabled = () =>
    vi.waitFor(() => expect(setButton()).not.toHaveAttribute("aria-disabled"));
  /**
   * The printings route lists MH2; the autocomplete route suggests nothing,
   * so no open list hides the rest of the form.
   */
  const routes = () =>
    fetchMock.mockImplementation(async (url) =>
      String(url).startsWith("/api/cards/printings")
        ? Response.json({ data: [MH2] })
        : Response.json({ data: [] }),
    );
  const printingsCalls = () =>
    fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.startsWith("/api/cards/printings"));
  const chooseMh2 = async () => {
    await enabled();
    setButton().focus();
    await act(async () => {
      fireEvent.keyDown(setButton(), { key: "ArrowDown" });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: MH2.label }));
    });
  };

  test("with no card: Any set, aria-disabled but focusable, nothing fetched", async () => {
    render(<EntryForm />);
    expect(setButton()).toHaveTextContent("Any set");
    expect(setButton()).toHaveAttribute("aria-disabled", "true");
    expect(setButton()).not.toBeDisabled();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("the prefilled card's sets are looked up once on mount (UI-3); a submit with Any set adds no printing", async () => {
    routes();
    render(<EntryForm initialCard="Esper Sentinel" initialPrice="74.99" />);
    await enabled();
    expect(printingsCalls()).toEqual([
      "/api/cards/printings?name=Esper%20Sentinel",
    ]);
    expect(setButton()).toHaveTextContent("Any set");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=74.99",
    );
  });

  test.each(["Esper\uD800", "..", "   "])(
    "a prefilled card the guard rejects (%j) is never looked up",
    async (initialCard) => {
      routes();
      render(<EntryForm initialCard={initialCard} initialPrice="1" />);
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(printingsCalls()).toEqual([]);
    },
  );

  test("the URL's printing seeds the set (UI-4): it shows once the sets load, and a price-only resubmit keeps it", async () => {
    routes();
    render(
      <EntryForm
        initialCard="Esper Sentinel"
        initialPrice="74.99"
        initialPrinting={MH2.id}
      />,
    );
    await enabled();
    expect(setButton()).toHaveTextContent(MH2.label);
    fireEvent.change(priceInput(), { target: { value: "70" } });
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      `/Esper%20Sentinel?price=70&printing=${MH2.id}`,
    );
  });

  test("a navigation that lands takes the new URL printing into an unedited set (UI-4)", async () => {
    routes();
    const { rerender } = render(
      <EntryForm initialCard="Esper Sentinel" initialPrice="74.99" />,
    );
    rerender(
      <EntryForm
        initialCard="Esper Sentinel"
        initialPrice="74.99"
        initialPrinting={MH2.id}
      />,
    );
    await enabled();
    expect(setButton()).toHaveTextContent(MH2.label);
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      `/Esper%20Sentinel?price=74.99&printing=${MH2.id}`,
    );
  });

  test("leaving the card field lists its sets; a chosen set adds printing= to the pushed href", async () => {
    routes();
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    fireEvent.blur(cardInput());
    await chooseMh2();
    expect(setButton()).toHaveTextContent(MH2.label);
    expect(printingsCalls()).toEqual([
      "/api/cards/printings?name=Esper%20Sentinel",
    ]);
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      `/Esper%20Sentinel?price=74.99&printing=${MH2.id}`,
    );
  });

  test("Tab from the card field reaches the set picker while it loads (UI-3)", async () => {
    routes();
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    // Focus moves on; the picker is focusable before its sets arrive.
    fireEvent.blur(cardInput());
    setButton().focus();
    expect(setButton()).toHaveFocus();
    expect(setButton()).toHaveTextContent("Loading sets");
    await enabled();
  });

  test("changing the card text resets the set to Any set", async () => {
    routes();
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    fireEvent.blur(cardInput());
    await chooseMh2();
    fireEvent.change(cardInput(), { target: { value: "Esper Charm" } });
    expect(setButton()).toHaveTextContent("Any set");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Charm?price=74.99",
    );
  });

  test("a set chosen, the card changed and changed back: the submit has no printing (T4)", async () => {
    routes();
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    fireEvent.blur(cardInput());
    await chooseMh2();
    fireEvent.change(cardInput(), { target: { value: "Esper Charm" } });
    fireEvent.change(cardInput(), { target: { value: "Esper Sentinel" } });
    expect(setButton()).toHaveTextContent("Any set");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=74.99",
    );
  });

  test("a trailing space typed after choosing keeps the set (UI-8)", async () => {
    routes();
    render(<EntryForm />);
    fill("Esper Sentinel", "74.99");
    fireEvent.blur(cardInput());
    await chooseMh2();
    fireEvent.change(cardInput(), { target: { value: "Esper Sentinel " } });
    expect(setButton()).toHaveTextContent(MH2.label);
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      `/Esper%20Sentinel?price=74.99&printing=${MH2.id}`,
    );
  });
});

// S2.9 T11 (AC-2, AC-4; S2.9d9, S2.9d16): the form in CAD.
describe("the entry form in CAD (S2.9 T11)", () => {
  const RATE = { rateE4: 14371, date: "2026-12-11" };
  const inCad = () =>
    render(
      <CurrencyProvider currency="cad" rate={RATE}>
        <EntryForm />
      </CurrencyProvider>,
    );

  test('draws "CA$" beside the field; typing "CA$5" keeps "5"', () => {
    inCad();
    const sign = priceInput().parentElement!.querySelector(
      ".mm-currency-prefix",
    )!;
    expect(sign).toHaveTextContent(/^CA\$$/);
    expect(sign).toHaveAttribute("aria-hidden", "true");
    expect(priceInput().parentElement).toHaveAttribute("data-currency", "cad");
    fireEvent.change(priceInput(), { target: { value: "CA$5" } });
    expect(priceInput()).toHaveValue("5");
  });

  test("a submit writes cur=cad", () => {
    inCad();
    fill("Esper Sentinel", "100");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=100&cur=cad",
    );
  });

  // Critique M2: a USD amount pasted into a CAD field keeps its sign and is
  // rejected, never read as CA$50.
  test('a pasted "US$50" is invalid in CAD and never navigates', () => {
    inCad();
    fill("Esper Sentinel", "US$50");
    expect(priceInput()).toHaveValue("US$50");
    send();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByText(UI_COPY.validationError)).toBeInTheDocument();
  });

  test('a pasted "CA$50" is invalid in USD and never navigates', () => {
    render(
      <CurrencyProvider currency="usd" rate={RATE}>
        <EntryForm />
      </CurrencyProvider>,
    );
    fill("Esper Sentinel", "CA$50");
    expect(priceInput()).toHaveValue("CA$50");
    send();
    expect(router.push).not.toHaveBeenCalled();
  });

  test("with no provider a submit writes no cur (today's href)", () => {
    render(<EntryForm />);
    fill("Esper Sentinel", "100");
    send();
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=100",
    );
  });
});

// S2.12 T10 (AC-7): the same inputs push the same result URL, whichever
// order the fields are filled in. Run on origin/main first (Session Log).
describe("result URLs are unchanged (S2.12 T10, AC-7)", () => {
  const MH2 = {
    id: "f3537373-ef54-4578-9d05-6216420ee349",
    setName: "Modern Horizons 2",
    setCode: "MH2",
    collectorNumber: "12",
    label: "Modern Horizons 2 (MH2) · #12",
  };
  const RATE = { rateE4: 14371, date: "2026-12-11" };
  const setButton = () => screen.getByRole("button", { name: /^Set/ });

  beforeEach(() => {
    fetchMock.mockImplementation(async (url) =>
      String(url).startsWith("/api/cards/printings")
        ? Response.json({ data: [MH2] })
        : Response.json({ data: [] }),
    );
  });

  const chooseMh2 = async () => {
    fireEvent.blur(cardInput());
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveAttribute("aria-disabled"),
    );
    setButton().focus();
    await act(async () => {
      fireEvent.keyDown(setButton(), { key: "ArrowDown" });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: MH2.label }));
    });
    expect(setButton()).toHaveTextContent(MH2.label);
  };

  type Provider = "usd" | "cad" | null;
  const withProvider = (provider: Provider) =>
    provider === null ? (
      <EntryForm />
    ) : (
      <CurrencyProvider currency={provider} rate={RATE}>
        <EntryForm />
      </CurrencyProvider>
    );

  const ROWS: ReadonlyArray<
    readonly [string, Provider, string, boolean, string]
  > = [
    ["U1", "usd", "74.99", false, "/Esper%20Sentinel?price=74.99&cur=usd"],
    [
      "U2",
      "usd",
      "74.99",
      true,
      `/Esper%20Sentinel?price=74.99&cur=usd&printing=${MH2.id}`,
    ],
    ["C1", "cad", "100", false, "/Esper%20Sentinel?price=100&cur=cad"],
    [
      "C2",
      "cad",
      "100",
      true,
      `/Esper%20Sentinel?price=100&cur=cad&printing=${MH2.id}`,
    ],
    ["N1", null, "74.99", false, "/Esper%20Sentinel?price=74.99"],
  ];

  test.each(ROWS)(
    "%s: card, price, then set pushes its href once",
    async (_id, provider, price, withSet, href) => {
      render(withProvider(provider));
      fireEvent.change(cardInput(), { target: { value: "Esper Sentinel" } });
      fireEvent.change(priceInput(), { target: { value: price } });
      if (withSet) await chooseMh2();
      send();
      expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
    },
  );

  test.each(ROWS.filter((row) => row[3]))(
    "%s: card, set, then price pushes the same href once",
    async (_id, provider, price, _withSet, href) => {
      render(withProvider(provider));
      fireEvent.change(cardInput(), { target: { value: "Esper Sentinel" } });
      await chooseMh2();
      fireEvent.change(priceInput(), { target: { value: price } });
      send();
      expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
    },
  );
});

// S2.12 T7 and T8 (AC-3, AC-4, AC-6): the same order and disabled behaviour
// on /evaluate and above a result (Josh's ruling 3, 2026-12-17).
describe("field order (S2.12)", () => {
  const MH2 = {
    id: "f3537373-ef54-4578-9d05-6216420ee349",
    setName: "Modern Horizons 2",
    setCode: "MH2",
    collectorNumber: "12",
    label: "Modern Horizons 2 (MH2) · #12",
  };
  const setButton = () => screen.getByRole("button", { name: /^Set/ });
  const form = () => submit().closest("form")!;
  const tabOrder = () =>
    [
      ...form().querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        "input, button, select, textarea, [tabindex]",
      ),
    ].filter((el) => !el.disabled && el.tabIndex >= 0);

  beforeEach(() => {
    fetchMock.mockImplementation(async (url) =>
      String(url).startsWith("/api/cards/printings")
        ? Response.json({ data: [MH2] })
        : Response.json({ data: [] }),
    );
  });

  test("T7: empty: card, price, Set, then Evaluate in DOM order, no tabindex; Tab visits card, price, Set; the picker needs a card", () => {
    render(<EntryForm />);
    expect([...form().querySelectorAll("input, button")]).toEqual([
      cardInput(),
      priceInput(),
      setButton(),
      submit(),
    ]);
    expect(form().querySelector("[tabindex]")).toBeNull();
    expect(tabOrder()).toEqual([cardInput(), priceInput(), setButton()]);
    expect(setButton().closest("[data-needs-card]")).not.toBeNull();
    expect(setButton()).toHaveAccessibleDescription(UI_COPY.setNeedsCard);
  });

  test("T7: prefilled as above a result: the same order, Tab reaches Evaluate, and the picker starts without data-needs-card or tooltip", async () => {
    render(<EntryForm initialCard="Esper Sentinel" initialPrice="74.99" />);
    expect(tabOrder()).toEqual([
      cardInput(),
      priceInput(),
      setButton(),
      submit(),
    ]);
    expect(setButton().closest("[data-needs-card]")).toBeNull();
    expect(screen.queryByRole("tooltip")).toBeNull();
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveAttribute("aria-disabled"),
    );
  });

  test.each([
    ["empty", ""],
    ["whitespace", "   "],
  ])(
    "T8: clearing the name to %s disables the picker with its tooltip and resets the chosen set; the same name again keeps Any set",
    async (_name, cleared) => {
      render(<EntryForm />);
      fill("Esper Sentinel", "74.99");
      fireEvent.blur(cardInput());
      await vi.waitFor(() =>
        expect(setButton()).not.toHaveAttribute("aria-disabled"),
      );
      setButton().focus();
      await act(async () => {
        fireEvent.keyDown(setButton(), { key: "ArrowDown" });
      });
      await act(async () => {
        fireEvent.click(screen.getByRole("option", { name: MH2.label }));
      });
      expect(setButton()).toHaveTextContent(MH2.label);
      fireEvent.change(cardInput(), { target: { value: cleared } });
      expect(setButton()).toHaveTextContent("Any set");
      expect(setButton()).toHaveAttribute("aria-disabled", "true");
      expect(setButton().closest("[data-needs-card]")).not.toBeNull();
      expect(setButton()).toHaveAccessibleDescription(UI_COPY.setNeedsCard);
      fireEvent.change(cardInput(), { target: { value: "Esper Sentinel" } });
      expect(setButton().closest("[data-needs-card]")).toBeNull();
      expect(setButton()).toHaveTextContent("Any set");
      send();
      expect(router.push).toHaveBeenCalledExactlyOnceWith(
        "/Esper%20Sentinel?price=74.99",
      );
    },
  );
});

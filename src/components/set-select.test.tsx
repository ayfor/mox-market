// The optional Set picker (UI patch 2026-10-30, and its review): a Listbox
// named by its visible "Set" label, aria-disabled (still focusable) with
// "Any set" until the field's name resolves; useCardPrintings fetches the
// printings route after a debounce, once per name, aborting a stale request,
// only the newest answering, never for a name the card guard rejects.
import { SET_PICKER_LABELS } from "@/lib/copy/result-labels";
import { PRINTINGS_LOOKUP_DEBOUNCE_MS } from "@/lib/evaluation/consts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ANY_SET,
  chosenPrinting,
  setChoiceFor,
  SetSelect,
  useCardPrintings,
  type PrintingChoice,
  type PrintingsLookup,
} from "./set-select";

const MH2: PrintingChoice = {
  id: "f3537373-ef54-4578-9d05-6216420ee349",
  setName: "Modern Horizons 2",
  setCode: "MH2",
  collectorNumber: "12",
  label: "Modern Horizons 2 (MH2) · #12",
};
const SLD: PrintingChoice = {
  id: "f8b6c532-b837-42b6-9ed2-0231d0779626",
  setName: "Secret Lair Drop",
  setCode: "SLD",
  collectorNumber: "2123",
  label: "Secret Lair Drop (SLD) · #2123",
};

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A card text field and the picker, wired as the forms wire them. */
function Harness({ onChoose }: { onChoose?: (id: string) => void }) {
  const [card, setCard] = useState("");
  const [choice, setChoice] = useState(ANY_SET);
  const printings = useCardPrintings();
  const printing = chosenPrinting(choice, card);
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <input
        aria-label="Card"
        value={card}
        onChange={(event) => {
          const next = event.target.value;
          setCard(next);
          if (next.trim() !== card.trim()) setChoice(ANY_SET);
        }}
        onBlur={(event) => printings.request(event.currentTarget.value)}
      />
      <SetSelect
        card={card}
        lookup={printings.lookup}
        value={printing}
        onChange={(next) => {
          setChoice(setChoiceFor(card, next));
          onChoose?.(next);
        }}
        onRequest={() => printings.request(card)}
        className="mm-field mm-field--set"
        labelClassName="mm-field-label"
      />
      <output data-testid="printing">{printing}</output>
    </form>
  );
}

const cardField = () => screen.getByRole("textbox", { name: "Card" });
const setButton = () =>
  screen.getByRole("button", {
    name: new RegExp(`^${SET_PICKER_LABELS.label}`),
  });
const settle = (card: string) => {
  fireEvent.change(cardField(), { target: { value: card } });
  fireEvent.blur(cardField());
};
const tick = (ms = PRINTINGS_LOOKUP_DEBOUNCE_MS) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const openList = async () => {
  setButton().focus();
  await act(async () => {
    fireEvent.keyDown(setButton(), { key: "ArrowDown" });
  });
};
const optionTexts = () =>
  screen.getAllByRole("option").map((o) => o.textContent);

describe("chosenPrinting and setChoiceFor (UI-8)", () => {
  test("the choice is keyed by trimmed card text", () => {
    const choice = setChoiceFor("Esper Sentinel ", MH2.id);
    expect(choice).toEqual({ card: "Esper Sentinel", printing: MH2.id });
    expect(chosenPrinting(choice, "Esper Sentinel")).toBe(MH2.id);
    expect(chosenPrinting(choice, "  Esper Sentinel  ")).toBe(MH2.id);
    expect(
      chosenPrinting(
        { card: "Esper Sentinel", printing: MH2.id },
        "Esper Sentinel ",
      ),
    ).toBe(MH2.id);
    expect(chosenPrinting(choice, "Esper Charm")).toBe("");
    expect(chosenPrinting(ANY_SET, "Esper Sentinel")).toBe("");
  });
});

describe("the Set picker", () => {
  test("a button named by its visible Set label, aria-disabled but focusable, showing Any set", () => {
    render(<Harness />);
    const label = screen.getByText(SET_PICKER_LABELS.label);
    expect(label).toBeVisible();
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.any);
    expect(setButton()).toHaveAttribute("aria-disabled", "true");
    expect(setButton()).not.toBeDisabled();
    expect(setButton()).not.toHaveAttribute("aria-busy");
    expect(setButton()).toHaveClass("mm-selector-button", "mm-set-button");
    setButton().focus();
    expect(setButton()).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("the label's for= reaches the button, so clicking Set focuses it (UI-6)", async () => {
    fetchMock.mockResolvedValue(json({ data: [MH2] }));
    render(<Harness />);
    const label = screen.getByText(SET_PICKER_LABELS.label);
    expect(label.getAttribute("for")).toBe(setButton().id);
    expect(document.getElementById(label.getAttribute("for")!)).toBe(
      setButton(),
    );
    settle("Esper Sentinel");
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveAttribute("aria-disabled"),
    );
    fireEvent.click(label);
    expect(setButton()).toHaveFocus();
  });

  test("while unavailable, keys and clicks never open it", async () => {
    render(<Harness />);
    setButton().focus();
    for (const key of ["ArrowDown", "Enter", " "]) {
      await act(async () => {
        fireEvent.keyDown(setButton(), { key });
      });
    }
    fireEvent.click(setButton());
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  test("the debounce is pinned: nothing at DEBOUNCE - 1 ms, one fetch at DEBOUNCE (T7)", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(json({ data: [SLD, MH2] }));
    render(<Harness />);
    settle("  Esper Sentinel ");
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.loading);
    await tick(PRINTINGS_LOOKUP_DEBOUNCE_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await tick(1);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "/api/cards/printings?name=Esper%20Sentinel",
    );
    expect(setButton()).not.toHaveAttribute("aria-disabled");
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.any);
    // The same name again fetches nothing.
    fireEvent.blur(cardField());
    await tick();
    expect(fetchMock).toHaveBeenCalledOnce();
    vi.useRealTimers();
    await openList();
    expect(optionTexts()).toEqual([
      SET_PICKER_LABELS.any,
      SLD.label,
      MH2.label,
    ]);
  });

  test("unmounting aborts the in-flight request (T7)", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    const { unmount } = render(<Harness />);
    settle("Esper Sentinel");
    await tick();
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  test("unmounting inside the debounce fetches nothing (T7)", async () => {
    vi.useFakeTimers();
    const { unmount } = render(<Harness />);
    settle("Esper Sentinel");
    unmount();
    await tick();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("focusing the picker looks the card up, as leaving the field does (UI-3)", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(json({ data: [MH2] }));
    render(<Harness />);
    fireEvent.change(cardField(), { target: { value: "Esper Sentinel" } });
    fireEvent.focus(setButton());
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.loading);
    // The state is in the button's name (aria-labelledby is the label, then
    // the button itself), so a screen reader announces "Set Loading sets".
    const label = screen.getByText(SET_PICKER_LABELS.label);
    expect(setButton().getAttribute("aria-labelledby")?.split(" ")).toEqual([
      label.id,
      setButton().id,
    ]);
    await tick();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(setButton()).not.toHaveAttribute("aria-disabled");
  });

  test("Enter on the closed button opens the list and never submits the form (UI-7)", async () => {
    fetchMock.mockResolvedValue(json({ data: [MH2] }));
    const submitted = vi.fn();
    render(<Harness />);
    setButton().closest("form")!.addEventListener("submit", submitted);
    settle("Esper Sentinel");
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveAttribute("aria-disabled"),
    );
    setButton().focus();
    await act(async () => {
      fireEvent.keyDown(setButton(), { key: "Enter" });
    });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(optionTexts()).toEqual([SET_PICKER_LABELS.any, MH2.label]);
    expect(submitted).not.toHaveBeenCalled();
  });

  test("choosing a set shows it; editing the card text resets to Any set, and back again stays reset", async () => {
    fetchMock.mockResolvedValue(json({ data: [SLD, MH2] }));
    const onChoose = vi.fn();
    render(<Harness onChoose={onChoose} />);
    settle("Esper Sentinel");
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveAttribute("aria-disabled"),
    );
    await openList();
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: MH2.label }));
    });
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(MH2.id);
    expect(setButton()).toHaveTextContent(MH2.label);
    expect(screen.getByTestId("printing")).toHaveTextContent(MH2.id);
    // A trailing space is the same card: the choice stays (UI-8).
    fireEvent.change(cardField(), { target: { value: "Esper Sentinel " } });
    expect(screen.getByTestId("printing")).toHaveTextContent(MH2.id);
    fireEvent.change(cardField(), { target: { value: "Esper Sentinel!" } });
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.any);
    expect(setButton()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("printing")).toBeEmptyDOMElement();
    // Back to the resolved name: its sets return, but the choice stays reset.
    fireEvent.change(cardField(), { target: { value: "Esper Sentinel" } });
    expect(setButton()).not.toHaveAttribute("aria-disabled");
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.any);
    expect(screen.getByTestId("printing")).toBeEmptyDOMElement();
  });

  test("a newer name aborts the older request; the newer answers first and the stale late answer is ignored (T2)", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    const answers: Array<(res: Response) => void> = [];
    fetchMock.mockImplementation((_url, init) => {
      signals.push(init!.signal!);
      return new Promise<Response>((resolve) => answers.push(resolve));
    });
    render(<Harness />);
    settle("Esper Sentinel");
    await tick();
    settle("Esper Charm");
    expect(signals[0].aborted).toBe(true);
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // The newer answers first, then the stale one lands late.
    await act(async () => {
      answers[1](json({ data: [MH2] }));
    });
    expect(setButton()).not.toHaveAttribute("aria-disabled");
    await act(async () => {
      answers[0](json({ data: [SLD] }));
    });
    expect(setButton()).not.toHaveAttribute("aria-disabled");
    vi.useRealTimers();
    await openList();
    expect(optionTexts()).toEqual([SET_PICKER_LABELS.any, MH2.label]);
  });

  test("a name changed within the debounce never reaches the route", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(json({ data: [MH2] }));
    render(<Harness />);
    settle("Esper");
    settle("Esper Sentinel");
    await tick();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toContain("Esper%20Sentinel");
  });

  test.each([
    ["a lone high surrogate", "Esper\uD800"],
    ["a control character", "Esper\u0007"],
  ])(
    "%s is never sent and never sits on Loading sets (PS-2)",
    async (_name, card) => {
      vi.useFakeTimers();
      render(<Harness />);
      settle(card);
      expect(setButton()).not.toHaveTextContent(SET_PICKER_LABELS.loading);
      await tick();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.any);
      expect(setButton()).toHaveAttribute("aria-disabled", "true");
    },
  );

  test.each([
    {
      name: "a 404",
      answer: () => Promise.resolve(json({ error: "not_found" }, 404)),
      text: SET_PICKER_LABELS.any,
    },
    {
      name: "a 400",
      answer: () => Promise.resolve(json({ error: "invalid_name" }, 400)),
      text: SET_PICKER_LABELS.any,
    },
    {
      name: "a 502",
      answer: () => Promise.resolve(json({ error: "upstream" }, 502)),
      text: SET_PICKER_LABELS.unavailable,
    },
    {
      name: "a rejected fetch",
      answer: () => Promise.reject(new TypeError("fetch failed")),
      text: SET_PICKER_LABELS.unavailable,
    },
    {
      name: "a fetch that throws synchronously",
      answer: () => {
        throw new TypeError("bad URL");
      },
      text: SET_PICKER_LABELS.unavailable,
    },
    {
      name: "a body that is not a choice array",
      answer: () => Promise.resolve(json({ data: [{ id: 1 }] })),
      text: SET_PICKER_LABELS.unavailable,
    },
  ])("$name → aria-disabled, showing $text", async ({ answer, text }) => {
    fetchMock.mockImplementation(answer);
    render(<Harness />);
    settle("Esper Sentinel");
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveTextContent(SET_PICKER_LABELS.loading),
    );
    expect(setButton()).toHaveAttribute("aria-disabled", "true");
    expect(setButton()).toHaveTextContent(text);
  });

  test("after an error, leaving the field again retries", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(json({ data: [MH2] }));
    render(<Harness />);
    settle("Esper Sentinel");
    await vi.waitFor(() =>
      expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.unavailable),
    );
    fireEvent.blur(cardField());
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveAttribute("aria-disabled"),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("a blank field fetches nothing", async () => {
    vi.useFakeTimers();
    render(<Harness />);
    settle("   ");
    await tick();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// --- S2.7 T8 (AC-2, AC-6): the Set picker's loading indicator ---------------
describe("loading indicator (S2.7)", () => {
  const indicators = () =>
    setButton().querySelectorAll("[data-loading-indicator]");

  test("while loading the button holds one indicator before the chevron; its name and semantics are unchanged", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    render(<Harness />);
    expect(indicators()).toHaveLength(0);
    settle("Esper Sentinel");
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.loading);
    // Critique S27-SPEC-1: the indicator's 300 ms reveal counts from the
    // fetch, not from the debounce, so it mounts only once the request is out.
    expect(indicators()).toHaveLength(0);
    await tick();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(indicators()).toHaveLength(1);
    const indicator = indicators()[0];
    expect(indicator).toHaveAttribute("aria-hidden", "true");
    expect(indicator.nextElementSibling).toHaveClass("mm-selector-chevron");
    expect(indicator.previousElementSibling).toHaveClass("mm-selector-value");
    expect(setButton()).toHaveAttribute("aria-disabled", "true");
    expect(setButton()).not.toHaveAttribute("aria-busy");
    // Named "Set Loading sets" as before: aria-labelledby is the label, then
    // the button itself, whose only text is the value (the indicator is
    // aria-hidden and empty).
    const label = screen.getByText(SET_PICKER_LABELS.label);
    expect(setButton().getAttribute("aria-labelledby")?.split(" ")).toEqual([
      label.id,
      setButton().id,
    ]);
    expect(setButton().textContent).toBe(SET_PICKER_LABELS.loading);
  });

  test("no indicator during the debounce: it mounts with the fetch, at 150 ms, not at the pick (critique S27-SPEC-1)", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    render(<Harness />);
    settle("Esper Sentinel");
    await tick(PRINTINGS_LOOKUP_DEBOUNCE_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(setButton()).toHaveTextContent(SET_PICKER_LABELS.loading);
    expect(indicators()).toHaveLength(0);
    await tick(1);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(indicators()).toHaveLength(1);
  });

  test.each([
    {
      name: "two choices",
      answer: () => Promise.resolve(json({ data: [MH2, SLD] })),
      text: SET_PICKER_LABELS.any,
    },
    {
      name: "a 404",
      answer: () => Promise.resolve(json({ error: "not_found" }, 404)),
      text: SET_PICKER_LABELS.any,
    },
    {
      name: "a 400",
      answer: () => Promise.resolve(json({ error: "invalid_name" }, 400)),
      text: SET_PICKER_LABELS.any,
    },
    {
      name: "a 502",
      answer: () => Promise.resolve(json({ error: "upstream" }, 502)),
      text: SET_PICKER_LABELS.unavailable,
    },
    {
      name: "a rejected fetch",
      answer: () => Promise.reject(new TypeError("fetch failed")),
      text: SET_PICKER_LABELS.unavailable,
    },
  ])("$name clears it, reading $text", async ({ answer, text }) => {
    vi.useFakeTimers();
    let release: () => void = () => {};
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve, reject) => {
          release = () => void answer().then(resolve, reject);
        }),
    );
    render(<Harness />);
    settle("Esper Sentinel");
    await tick();
    expect(indicators()).toHaveLength(1);
    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(indicators()).toHaveLength(0);
    expect(setButton()).toHaveTextContent(text);
  });

  test("a newer name keeps one indicator, never two; unmounting while loading leaves none", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const { unmount } = render(<Harness />);
    settle("Esper Sentinel");
    await tick();
    expect(indicators()).toHaveLength(1);
    // The newer name aborts the first fetch: its indicator goes with it, and
    // the next mounts with the next fetch.
    settle("Esper Charm");
    expect(indicators()).toHaveLength(0);
    await tick();
    expect(document.querySelectorAll("[data-loading-indicator]")).toHaveLength(
      1,
    );
    unmount();
    expect(document.querySelectorAll("[data-loading-indicator]")).toHaveLength(
      0,
    );
  });
});

// S2.12 T3 to T5 (AC-4 to AC-6; S2.12d6 to S2.12d9): with no card name the
// picker needs one: aria-disabled (still focusable), dimmed by
// data-needs-card, never opening, with Josh's tooltip as its description.
describe("needs a card (S2.12)", () => {
  const PROMPT = "Enter a card name to choose a set.";
  const wrapper = () => setButton().closest(".mm-field--set")!;
  const tooltip = () => screen.queryByRole("tooltip");

  /** The picker alone, with a fixed card text and a submit spy. */
  function Fixed({
    card,
    lookup = null,
    onChange = () => {},
    onSubmit = () => {},
  }: {
    card: string;
    lookup?: PrintingsLookup | null;
    onChange?: (printing: string) => void;
    onSubmit?: () => void;
  }) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <SetSelect
          card={card}
          lookup={lookup}
          value=""
          onChange={onChange}
          className="mm-field mm-field--set"
          labelClassName="mm-field-label"
        />
      </form>
    );
  }

  test.each([
    ["empty", ""],
    ["whitespace only", "   "],
  ])(
    "T3: a %s card: aria-disabled, focusable, data-needs-card, one tooltip that is the button's description; nothing fetched",
    async (_name, card) => {
      render(<Fixed card={card} />);
      expect(setButton()).toHaveAttribute("aria-disabled", "true");
      expect(setButton()).not.toBeDisabled();
      expect(setButton()).not.toHaveAttribute("disabled");
      setButton().focus();
      expect(setButton()).toHaveFocus();
      expect(wrapper()).toHaveAttribute("data-needs-card");
      const tips = screen.getAllByRole("tooltip");
      expect(tips).toHaveLength(1);
      expect(tips[0]).toHaveTextContent(PROMPT);
      expect(tips[0]).toHaveClass("mm-set-tooltip");
      expect(
        setButton().getAttribute("aria-describedby")?.split(" "),
      ).toContain(tips[0].id);
      expect(setButton()).toHaveAccessibleDescription(PROMPT);
      expect(setButton()).toHaveTextContent("Any set");
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  test("T3: with a card name and no lookup yet: no data-needs-card, no tooltip, no description, still aria-disabled as shipped (Deviation 1)", () => {
    render(<Fixed card="Esper Sentinel" />);
    expect(wrapper()).not.toHaveAttribute("data-needs-card");
    expect(tooltip()).toBeNull();
    expect(setButton()).not.toHaveAttribute("aria-describedby");
    expect(setButton()).toHaveAccessibleDescription("");
    expect(setButton()).toHaveAttribute("aria-disabled", "true");
  });

  test("T4: no pointer, mouse or key opens it, nothing is chosen, and Enter never submits the form", async () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    render(<Fixed card="" onChange={onChange} onSubmit={onSubmit} />);
    setButton().focus();
    await act(async () => {
      fireEvent.pointerDown(setButton());
      fireEvent.mouseDown(setButton());
      fireEvent.click(setButton());
    });
    expect(screen.queryByRole("listbox")).toBeNull();
    for (const key of ["Enter", " ", "ArrowDown", "ArrowUp"]) {
      await act(async () => {
        fireEvent.keyDown(setButton(), { key });
        fireEvent.keyUp(setButton(), { key });
      });
      expect(screen.queryByRole("listbox"), key).toBeNull();
    }
    expect(onChange).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(setButton()).toHaveFocus();
  });

  test("T4: Tab's default is left to the browser while it is aria-disabled, so focus can move on (Deviation 6)", () => {
    render(<Fixed card="" />);
    setButton().focus();
    // fireEvent returns false when a handler called preventDefault.
    expect(fireEvent.keyDown(setButton(), { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(setButton(), { key: "Tab", shiftKey: true })).toBe(
      true,
    );
  });

  // Critique S212-REG-1: with a name typed the button is still aria-disabled
  // until printings arrive, and Headless UI would cancel Tab there too; these
  // are the states AC-3's tab order runs through on all three forms.
  test.each<[string, PrintingsLookup | null]>([
    ["no lookup yet", null],
    ["Loading sets (debounce)", { name: "Esper Sentinel", status: "loading" }],
    [
      "Loading sets (fetching)",
      { name: "Esper Sentinel", status: "loading", fetching: true },
    ],
    ["Sets unavailable", { name: "Esper Sentinel", status: "error" }],
    ["no such card", { name: "Esper Sentinel", status: "missing" }],
  ])(
    "T4: with a name typed and %s, the button is aria-disabled and Tab and Shift+Tab are left to the browser (critique S212-REG-1)",
    (_name, lookup) => {
      render(<Fixed card="Esper Sentinel" lookup={lookup} />);
      expect(wrapper()).not.toHaveAttribute("data-needs-card");
      expect(setButton()).toHaveAttribute("aria-disabled", "true");
      setButton().focus();
      expect(fireEvent.keyDown(setButton(), { key: "Tab" })).toBe(true);
      expect(
        fireEvent.keyDown(setButton(), { key: "Tab", shiftKey: true }),
      ).toBe(true);
    },
  );

  // Critique A11Y-2: a tooltip shown by hover while focus is elsewhere is
  // still dismissed by Escape (WCAG 1.4.13), and only while hovered.
  test("T5: Escape anywhere dismisses a hovered tooltip while focus is in another field; not when it is not hovered (critique A11Y-2)", () => {
    render(
      <>
        <input aria-label="Elsewhere" />
        <Fixed card="" />
      </>,
    );
    const elsewhere = screen.getByRole("textbox", { name: "Elsewhere" });
    elsewhere.focus();
    fireEvent.keyDown(elsewhere, { key: "Escape" });
    expect(wrapper()).not.toHaveAttribute("data-tooltip-dismissed");
    fireEvent.mouseEnter(wrapper());
    fireEvent.keyDown(elsewhere, { key: "Escape" });
    expect(wrapper()).toHaveAttribute("data-tooltip-dismissed");
    expect(elsewhere).toHaveFocus();
    fireEvent.mouseLeave(wrapper());
    expect(wrapper()).not.toHaveAttribute("data-tooltip-dismissed");
    fireEvent.keyDown(elsewhere, { key: "Escape" });
    expect(wrapper()).not.toHaveAttribute("data-tooltip-dismissed");
  });

  test("T5: Escape dismisses the tooltip (data-tooltip-dismissed) and keeps the description; blur and mouseleave clear it", () => {
    render(<Fixed card="" />);
    setButton().focus();
    fireEvent.keyDown(setButton(), { key: "Escape" });
    expect(wrapper()).toHaveAttribute("data-tooltip-dismissed");
    expect(setButton()).toHaveAccessibleDescription(PROMPT);
    fireEvent.blur(setButton());
    expect(wrapper()).not.toHaveAttribute("data-tooltip-dismissed");
    setButton().focus();
    fireEvent.keyDown(setButton(), { key: "Escape" });
    expect(wrapper()).toHaveAttribute("data-tooltip-dismissed");
    fireEvent.mouseLeave(wrapper());
    expect(wrapper()).not.toHaveAttribute("data-tooltip-dismissed");
  });

  test("T3: typing a name removes the tooltip; clearing it brings it back and resets a chosen set to Any set (AC-6)", async () => {
    fetchMock.mockResolvedValue(json({ data: [MH2] }));
    const onChoose = vi.fn();
    render(<Harness onChoose={onChoose} />);
    expect(tooltip()).toHaveTextContent(PROMPT);
    settle("Esper Sentinel");
    expect(tooltip()).toBeNull();
    await vi.waitFor(() =>
      expect(setButton()).not.toHaveAttribute("aria-disabled"),
    );
    await openList();
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: MH2.label }));
    });
    expect(onChoose).toHaveBeenCalledWith(MH2.id);
    expect(screen.getByTestId("printing")).toHaveTextContent(MH2.id);
    fireEvent.change(cardField(), { target: { value: "" } });
    expect(setButton()).toHaveTextContent("Any set");
    expect(setButton()).toHaveAttribute("aria-disabled", "true");
    expect(wrapper()).toHaveAttribute("data-needs-card");
    expect(setButton()).toHaveAccessibleDescription(PROMPT);
    expect(screen.getByTestId("printing")).toHaveTextContent("");
  });
});

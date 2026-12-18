// T6 (AC-2, AC-10; S2.4d4, S2.4d5): the landing page renders LandingForm and
// takes every visible string from LANDING_COPY; it defines no title of its
// own, so the root layout's title.default applies, and its description is
// the copy module's.
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { LANDING_COPY } from "@/lib/copy/entry-points";
import { FORM_LABELS, SET_PICKER_LABELS } from "@/lib/copy/result-labels";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { fireEvent, render, screen } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";
import { LandingForm } from "./landing-form";
import { metadata as layoutMetadata } from "./layout";
import LandingPage, { metadata } from "./page";

// S2.9: the page reads the currency preference before rendering.
const currencyState = vi.hoisted(() => ({
  preference: null as "usd" | "cad" | null,
}));
vi.mock("./currency-rate", () => ({
  readPreference: async () => currencyState.preference,
  todaysRate: async () => null,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("next/font/local", () => ({
  default: () => ({
    variable: "font-inter",
    className: "font-inter",
    style: {},
  }),
}));

/** Every element in a tree of unrendered elements, depth first. */
function elementsIn(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elementsIn(props.children)];
}

/**
 * Text with each <br> read as a line break. Each break follows a space
 * (S2.5d4), which collapses at the end of a designed line.
 */
const linesOf = (element: Element) =>
  [...element.childNodes]
    .map((node) => (node.nodeName === "BR" ? "\n" : node.textContent))
    .join("")
    .split("\n")
    .map((line) => line.trimEnd());

describe("the landing page (T6, AC-2, AC-10)", () => {
  test("renders LandingForm, and no element carries an action", async () => {
    expect(
      elementsIn(await LandingPage()).some((e) => e.type === LandingForm),
    ).toBe(true);
    const { container } = render(await LandingPage());
    expect(container.querySelector("[action]")).toBeNull();
    expect(container.querySelectorAll("form")).toHaveLength(1);
  });

  test("every visible string is its LANDING_COPY constant", async () => {
    const { container } = render(await LandingPage());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      LANDING_COPY.wordmarkTop,
    );
    expect(
      container.querySelector(".landing-wordmark.market")?.textContent,
    ).toBe(LANDING_COPY.wordmarkBottom);
    expect(container.querySelector(".landing-tagline")?.textContent).toBe(
      LANDING_COPY.tagline,
    );
    const question = container.querySelector(".landing-ruby-question")!;
    expect(linesOf(question)).toEqual(["Should", "you buy", "it?"]);
    expect(linesOf(question).join(" ")).toBe(LANDING_COPY.question);
    const prompt = container.querySelector(".landing-prompt")!;
    expect(linesOf(prompt)).toEqual([...LANDING_COPY.prompt]);
    expect(
      screen.getByRole("combobox", { name: FORM_LABELS.card }),
    ).toHaveAttribute("placeholder", LANDING_COPY.cardPlaceholder);
    expect(
      screen.getByRole("textbox", { name: FORM_LABELS.price }),
    ).toHaveAttribute("placeholder", LANDING_COPY.pricePlaceholder);
    expect(
      screen.getByRole("button", { name: FORM_LABELS.submit }),
    ).toBeDisabled();
    expect(screen.getByText(UI_COPY.submitHelper)).toBeInTheDocument();
    // The decorative glyphs stay; nothing else holds text.
    const known = [
      LANDING_COPY.wordmarkTop,
      LANDING_COPY.wordmarkBottom,
      LANDING_COPY.tagline,
      ["Should", "you buy", "it?"].join(" "),
      LANDING_COPY.prompt.join(" "),
      SET_PICKER_LABELS.label,
      SET_PICKER_LABELS.any,
      FORM_LABELS.pricePrefix,
      FORM_LABELS.submit,
      UI_COPY.submitHelper,
      // S2.12: the Set picker's tooltip, rendered while the card is empty.
      UI_COPY.setNeedsCard,
      "+",
      "◇",
      "+",
    ];
    let rest = container.textContent!;
    for (const text of known) rest = rest.replace(text, "");
    expect(rest.trim()).toBe("");
  });

  test("metadata: no title (the layout's default applies) and the copy module's description", () => {
    expect(metadata.title).toBeUndefined();
    expect(metadata.description).toBe(LANDING_COPY.description);
    const title = layoutMetadata.title as { default: string };
    expect(title.default).toBe("Mox Market — Should you buy it?");
  });
});

// S2.5 T5 (AC-4, S2.5d4) and T8 (AC-7): below 768 px Landing A is the DOM
// order itself, and the designed breaks reflow with real spaces.
describe("the landing page on phones (S2.5 T5, T8)", () => {
  test("DOM order: logo, Mox, Market, tagline, the question, the prompt, the form", async () => {
    const { container } = render(await LandingPage());
    const parts = [
      container.querySelector("img.landing-hex-gem"),
      screen.getByRole("heading", { level: 1 }),
      container.querySelector(".landing-wordmark.market"),
      container.querySelector(".landing-tagline"),
      screen.getByRole("heading", { level: 2 }),
      container.querySelector(".landing-prompt"),
      container.querySelector("form"),
    ];
    for (const part of parts) expect(part).not.toBeNull();
    for (let i = 1; i < parts.length; i++) {
      expect(
        parts[i - 1]!.compareDocumentPosition(parts[i]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
        `part ${i} follows part ${i - 1}`,
      ).toBeTruthy();
    }
  });

  test("the prompt and the question read with single spaces once the breaks hide", async () => {
    const { container } = render(await LandingPage());
    expect(container.querySelector(".landing-prompt")!.textContent).toBe(
      "Enter a Card and a Price. We'll Tell You.",
    );
    expect(container.querySelector(".landing-ruby-question")!.textContent).toBe(
      LANDING_COPY.question,
    );
    // Each break follows exactly one space.
    for (const br of container.querySelectorAll(".landing-prompt br")) {
      expect(br.previousSibling?.textContent).toBe(" ");
    }
  });

  test("the landing renders no top bar (AC-7)", async () => {
    const { container } = render(await LandingPage());
    expect(container.querySelector("nav")).toBeNull();
    expect(container.querySelector(".mm-nav")).toBeNull();
  });
});

// AC-5, critique S29-SPEC-2: a CAD preference with no usable rate falls back
// to USD and says so once, beside the price field.
describe("the landing with a CAD preference and no rate (S2.9 critique)", () => {
  test("shows CURRENCY_COPY.unavailable once; a USD visitor sees none", async () => {
    currencyState.preference = "cad";
    const cad = render(await LandingPage());
    expect(screen.getAllByText(CURRENCY_COPY.unavailable)).toHaveLength(1);
    cad.unmount();
    currencyState.preference = null;
    render(await LandingPage());
    expect(screen.queryByText(CURRENCY_COPY.unavailable)).toBeNull();
  });
});

// S2.12 T11 (AC-2): typing in the card field never remounts the outlined gem
// or changes its source, size or any attribute. Necessary, not sufficient:
// the flicker was compositing (plan AC-1), so T13's frame check proves the
// fix; this passes on main too (Deviation 2).
describe("the gem is steady while typing (S2.12)", () => {
  test("the same img node with the same attributes after each of 14 keystrokes; the wrap unchanged", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: ["Esper Sentinel"] })),
    );
    try {
      const { container } = render(await LandingPage());
      const wrap = container.querySelector(".landing-iso-gem-wrap")!;
      const img = container.querySelector("img.landing-iso-gem")!;
      const attributes = (el: Element) =>
        Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));
      const imgBefore = attributes(img);
      // Headless UI may mark the wrap inert while the list is open (plan
      // AC-1: no pixel changes from it), so its class is what must hold.
      const wrapClass = wrap.className;
      const childrenBefore = [...wrap.childNodes];
      expect(imgBefore.src).toBe("/assets/iso-hex-gem.png");
      const input = screen.getByRole("combobox", { name: "Card" });
      const text = "Esper Sentinel";
      for (let i = 1; i <= text.length; i++) {
        fireEvent.change(input, { target: { value: text.slice(0, i) } });
        const now = container.querySelector("img.landing-iso-gem");
        expect(now).toBe(img);
        expect(attributes(now!)).toEqual(imgBefore);
        expect(container.querySelector(".landing-iso-gem-wrap")).toBe(wrap);
        expect(wrap.className).toBe(wrapClass);
        expect([...wrap.childNodes]).toEqual(childrenBefore);
      }
      expect(input).toHaveValue(text);
      // With the suggestion list open, still the same node and attributes.
      await screen.findByRole("listbox");
      expect(container.querySelector("img.landing-iso-gem")).toBe(img);
      expect(attributes(img)).toEqual(imgBefore);
      expect([...wrap.childNodes]).toEqual(childrenBefore);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

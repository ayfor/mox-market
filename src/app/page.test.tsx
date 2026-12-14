// T6 (AC-2, AC-10; S2.4d4, S2.4d5): the landing page renders LandingForm and
// takes every visible string from LANDING_COPY; it defines no title of its
// own, so the root layout's title.default applies, and its description is
// the copy module's.
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { LANDING_COPY } from "@/lib/copy/entry-points";
import { FORM_LABELS, SET_PICKER_LABELS } from "@/lib/copy/result-labels";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { render, screen } from "@testing-library/react";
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

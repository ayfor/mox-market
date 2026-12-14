// S2.8 T3 (AC-2, AC-3, AC-5, AC-7), T4 (AC-4) and T5 (AC-6, AC-10): the
// price graph by props. The text alternative, labels and empty states come
// from the copy modules; every price goes through the one formatting helper;
// the component is a server component with no colour of its own.
import { MONTH_LABELS, PRICE_GRAPH_COPY } from "@/lib/copy/price-graph";
import { FORM_LABELS } from "@/lib/copy/result-labels";
import type { Evaluation } from "@/lib/evaluation/build-evaluation";
import { formatCents } from "@/lib/evaluation/tiles";
import { dailyHistory, flat, ramp } from "@/lib/recommendation/fixtures";
import type { PriceSnapshot } from "@/lib/recommendation/types";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASK_DASH, PriceGraph } from "./price-graph";

vi.mock("@/lib/evaluation/tiles", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/lib/evaluation/tiles")>();
  return { ...original, formatCents: vi.fn(original.formatCents) };
});

beforeEach(() => {
  vi.mocked(formatCents).mockClear();
});

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

const AS_OF = "2026-10-10";
const RISING = dailyHistory(AS_OF, ramp(30, 5000, 50));
const FALLING = dailyHistory(AS_OF, ramp(30, 6450, -50));
const FLAT = dailyHistory(AS_OF, flat(30, 5917));
const row = (date: string, priceCents: number): PriceSnapshot => ({
  date,
  priceCents,
});
const GAPPY: PriceSnapshot[] = [
  ...["09-10", "09-11", "09-12", "09-13", "09-14"].map((d, i) =>
    row(`2026-${d}`, 5000 + 50 * i),
  ),
  ...["09-20", "09-21", "09-22", "09-23", "09-24"].map((d) =>
    row(`2026-${d}`, 5300),
  ),
  row("2026-10-01", 5250),
  ...["10-05", "10-06", "10-07", "10-08", "10-09"].map((d, i) =>
    row(`2026-${d}`, 5100 + 50 * i),
  ),
];
const TWO = [row("2026-10-08", 5900), row("2026-10-09", 5917)];
const SINGLE = [row("2026-10-09", 5917)];

/** The fields PriceGraph reads; the rest of an ok evaluation is not drawn. */
function okWith(
  rows: readonly PriceSnapshot[],
  askingPriceCents: number,
  historyUnavailable = false,
): OkEvaluation {
  return {
    status: "ok",
    priceHistory: { asOf: AS_OF, rows },
    askingPriceCents,
    historyUnavailable,
  } as unknown as OkEvaluation;
}

const NAMES: [string, readonly PriceSnapshot[], number, string][] = [
  [
    "RISING, 5400",
    RISING,
    5400,
    "Price history, Sep 10 to Oct 9: low $50.00, high $64.50, latest $64.50. Your price $54.00.",
  ],
  [
    "FALLING, 5400",
    FALLING,
    5400,
    "Price history, Sep 10 to Oct 9: low $50.00, high $64.50, latest $50.00. Your price $54.00.",
  ],
  [
    "FLAT, 5917",
    FLAT,
    5917,
    "Price history, Sep 10 to Oct 9: low $59.17, high $59.17, latest $59.17. Your price $59.17.",
  ],
  [
    "GAPPY, 5200",
    GAPPY,
    5200,
    "Price history, Sep 10 to Oct 9: low $50.00, high $53.00, latest $53.00. Your price $52.00.",
  ],
  [
    "TWO, 5400",
    TWO,
    5400,
    "Price history, Oct 8 to Oct 9: low $59.00, high $59.17, latest $59.17. Your price $54.00.",
  ],
  [
    "RISING, 100000",
    RISING,
    100000,
    "Price history, Sep 10 to Oct 9: low $50.00, high $64.50, latest $64.50. Your price $1,000.00.",
  ],
  [
    "RISING, 1",
    RISING,
    1,
    "Price history, Sep 10 to Oct 9: low $50.00, high $64.50, latest $64.50. Your price $0.01.",
  ],
];

const vertexCount = (d: string) => (d.match(/[ML]/g) ?? []).length;

describe("the graph (S2.8 T3)", () => {
  test.each(NAMES)(
    "%s: the svg's accessible name",
    (_n, rows, asking, name) => {
      const { container } = render(
        <PriceGraph evaluation={okWith(rows, asking)} />,
      );
      const svg = screen.getByRole("img", { name });
      expect(svg.tagName.toLowerCase()).toBe("svg");
      expect(
        screen.getByRole("heading", { name: PRICE_GRAPH_COPY.heading }),
      ).toBeInTheDocument();
      const askLabel = container.querySelector(".mm-price-graph-legend")!;
      expect(askLabel.textContent).toBe(
        `${FORM_LABELS.price} ${formatCentsOriginal(asking)}`,
      );
      // One dashed asking line, after every series and dot path (AC-2).
      const asks = container.querySelectorAll("line.mm-price-graph-ask");
      expect(asks).toHaveLength(1);
      expect(asks[0].getAttribute("stroke-dasharray")).toBe(ASK_DASH);
      expect(ASK_DASH.trim()).not.toBe("");
      const marks = [
        ...svg.querySelectorAll(
          "path.mm-price-graph-series, path.mm-price-graph-dot, line.mm-price-graph-ask",
        ),
      ];
      expect(marks.at(-1)).toBe(asks[0]);
      // The x labels are the window's ends.
      const dates = [...container.querySelectorAll(".mm-price-graph-date")].map(
        (el) => el.textContent,
      );
      expect(dates).toEqual(["Sep 10", "Oct 10"]);
      // Every label is hidden from assistive tech; the svg's name carries the facts.
      for (const label of container.querySelectorAll(
        ".mm-price-graph-label, .mm-price-graph-legend, .mm-price-graph-date",
      )) {
        expect(
          label.closest('[aria-hidden="true"]'),
          label.textContent!,
        ).not.toBeNull();
      }
      // Every vertex is a stored row (AC-3).
      const ds = [
        ...svg.querySelectorAll(
          "path.mm-price-graph-series, path.mm-price-graph-dot",
        ),
      ].map((p) => p.getAttribute("d")!);
      expect(ds.reduce((n, d) => n + vertexCount(d), 0)).toBe(rows.length);
    },
  );

  test("GAPPY: three runs and one dot, a zero-length subpath; 16 vertices in all (AC-3)", () => {
    const { container } = render(
      <PriceGraph evaluation={okWith(GAPPY, 5200)} />,
    );
    const series = [
      ...container.querySelectorAll("path.mm-price-graph-series"),
    ];
    const dots = [...container.querySelectorAll("path.mm-price-graph-dot")];
    expect(series).toHaveLength(3);
    expect(dots).toHaveLength(1);
    expect(dots[0].getAttribute("d")).toMatch(/^M [\d.]+ [\d.]+ h 0$/);
    for (const s of series) {
      expect(s.getAttribute("d")!.match(/M/g)).toHaveLength(1);
      expect(vertexCount(s.getAttribute("d")!)).toBe(5);
    }
    const total = [...series, ...dots].reduce(
      (n, p) => n + vertexCount(p.getAttribute("d")!),
      0,
    );
    expect(total).toBe(16);
  });

  // Critique S28-SPEC-1: exact attributes, so a flipped, mirrored or
  // slanted drawing fails. Worked by hand from S2.8d7's domain.
  test("RISING, 5400: the series runs from (0, 916.67) to (966.67, 83.33); the asking line is level at 686.78", () => {
    const { container } = render(
      <PriceGraph evaluation={okWith(RISING, 5400)} />,
    );
    // Domain [4855, 6595], span 1740: y = (6595 - cents) / 1740 x 1000.
    const d = container
      .querySelector("path.mm-price-graph-series")!
      .getAttribute("d")!;
    expect(d.startsWith("M 0 916.67 L 33.33 887.93 ")).toBe(true);
    expect(d.endsWith(" L 966.67 83.33")).toBe(true);
    const ask = container.querySelector("line.mm-price-graph-ask")!;
    expect(["x1", "x2", "y1", "y2"].map((a) => ask.getAttribute(a))).toEqual([
      "0",
      "1000",
      "686.78",
      "686.78",
    ]);
    const rules = [
      ...container.querySelectorAll("line.mm-price-graph-rule"),
    ].map((r) => [r.getAttribute("y1"), r.getAttribute("y2")]);
    expect(rules).toEqual([
      ["83.33", "83.33"],
      ["916.67", "916.67"],
    ]);
  });

  test("GAPPY, 5200: the lone Oct 1 row is a dot at (700, 222.22); the asking line is level at 361.11", () => {
    const { container } = render(
      <PriceGraph evaluation={okWith(GAPPY, 5200)} />,
    );
    // Domain [4970, 5330], span 360.
    expect(
      container.querySelector("path.mm-price-graph-dot")!.getAttribute("d"),
    ).toBe("M 700 222.22 h 0");
    const series = [
      ...container.querySelectorAll("path.mm-price-graph-series"),
    ].map((p) => p.getAttribute("d"));
    expect(series[0]).toBe(
      "M 0 916.67 L 33.33 777.78 L 66.67 638.89 L 100 500 L 133.33 361.11",
    );
    expect(series[2]).toBe(
      "M 833.33 638.89 L 866.67 500 L 900 361.11 L 933.33 222.22 L 966.67 83.33",
    );
    const ask = container.querySelector("line.mm-price-graph-ask")!;
    expect(["x1", "x2", "y1", "y2"].map((a) => ask.getAttribute(a))).toEqual([
      "0",
      "1000",
      "361.11",
      "361.11",
    ]);
  });

  test("the y labels: low and high for RISING, one for FLAT", () => {
    const rising = render(<PriceGraph evaluation={okWith(RISING, 5400)} />);
    expect(
      [...rising.container.querySelectorAll(".mm-price-graph-label")].map(
        (el) => el.textContent,
      ),
    ).toEqual(["$64.50", "$50.00"]);
    rising.unmount();
    const flatGraph = render(<PriceGraph evaluation={okWith(FLAT, 5917)} />);
    expect(
      [...flatGraph.container.querySelectorAll(".mm-price-graph-label")].map(
        (el) => el.textContent,
      ),
    ).toEqual(["$59.17"]);
    expect(
      flatGraph.container.querySelectorAll("line.mm-price-graph-rule"),
    ).toHaveLength(1);
  });

  test("labels reach CSS as a position, never a colour", () => {
    const { container } = render(
      <PriceGraph evaluation={okWith(RISING, 5400)} />,
    );
    for (const label of container.querySelectorAll<HTMLElement>(
      ".mm-price-graph-label",
    )) {
      const y = Number(label.style.getPropertyValue("--mm-graph-y"));
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
      expect(label.getAttribute("style")).not.toMatch(/color|#|rgb/);
    }
  });

  // Critique A11Y-LAYOUT-1: no label sits over the data. The asking price
  // is a legend in the heading row, with a dashed swatch that is not the
  // plotted line; the price labels sit in the gutter the plot is inset by.
  test.each<[string, readonly PriceSnapshot[], number]>([
    ["RISING, 5400", RISING, 5400],
    ["RISING, 6300 (near the latest price)", RISING, 6300],
    ["FALLING, 5100 (near the latest price)", FALLING, 5100],
    ["RISING, 100000", RISING, 100000],
  ])(
    "%s: the asking label is a legend outside the plot; price labels sit in its gutter",
    (_n, rows, asking) => {
      const { container } = render(
        <PriceGraph evaluation={okWith(rows, asking)} />,
      );
      const plot = container.querySelector(".mm-price-graph-plot")!;
      const legend = container.querySelector(".mm-price-graph-legend")!;
      expect(legend.closest(".mm-price-graph-head")).not.toBeNull();
      expect(plot.contains(legend)).toBe(false);
      expect(plot.textContent).not.toContain(FORM_LABELS.price);
      const swatch = legend.querySelector("line.mm-price-graph-ask-swatch")!;
      expect(swatch.getAttribute("stroke-dasharray")).toBe(ASK_DASH);
      // The figure carries the gutter's width, as wide as the widest label.
      const figure = container.querySelector<HTMLElement>(
        ".mm-price-graph-figure",
      )!;
      const labels = [
        ...container.querySelectorAll<HTMLElement>(".mm-price-graph-label"),
      ].map((l) => l.textContent!.length);
      expect(figure.style.getPropertyValue("--mm-graph-gutter")).toBe(
        `${Math.max(...labels)}ch`,
      );
    },
  );

  test("no asking label in the empty state: there is no line to label", () => {
    const { container } = render(
      <PriceGraph evaluation={okWith(SINGLE, 5400)} />,
    );
    expect(container.querySelector(".mm-price-graph-legend")).toBeNull();
  });

  test("every price string comes through the one helper (S2.8d8)", () => {
    const { container } = render(
      <PriceGraph evaluation={okWith(RISING, 5400)} />,
    );
    const formatted = vi
      .mocked(formatCents)
      .mock.results.map((r) => r.value as string);
    const prices =
      (container.textContent ?? "").match(/\$[\d,]+\.\d{2}/g) ?? [];
    const named =
      container
        .querySelector("svg[role=img]")!
        .getAttribute("aria-label")!
        .match(/\$[\d,]+\.\d{2}/g) ?? [];
    expect(prices.length + named.length).toBeGreaterThan(0);
    for (const price of [...prices, ...named]) {
      expect(formatted).toContain(price);
    }
    const source = readFileSync(
      path.join(__dirname, "price-graph.tsx"),
      "utf8",
    );
    expect(source.match(/formatCents\(/g)).toHaveLength(1);
  });

  test("month labels come from MONTH_LABELS", () => {
    const { container } = render(<PriceGraph evaluation={okWith(TWO, 5400)} />);
    const dates = [...container.querySelectorAll(".mm-price-graph-date")].map(
      (el) => el.textContent!.split(" ")[0],
    );
    for (const month of dates) expect(MONTH_LABELS).toContain(month);
  });
});

describe("empty states (S2.8 T4, AC-4)", () => {
  test.each([
    ["SINGLE", SINGLE],
    ["EMPTY", []],
  ])("%s: the too-little-history text, no svg", (_n, rows) => {
    const { container } = render(
      <PriceGraph evaluation={okWith(rows, 5400)} />,
    );
    const section = container.querySelector("section.mm-price-graph")!;
    expect(section).not.toBeNull();
    expect(section.querySelector("h2")).toHaveTextContent(
      PRICE_GRAPH_COPY.heading,
    );
    expect(section.querySelector("p.mm-price-graph-empty")).toHaveTextContent(
      PRICE_GRAPH_COPY.empty,
    );
    expect(PRICE_GRAPH_COPY.empty).toBe("Not enough price history to graph.");
    expect(container.querySelector("svg")).toBeNull();
  });

  test("historyUnavailable: the failed-read text, no svg, even with rows", () => {
    for (const rows of [[], RISING]) {
      const { container, unmount } = render(
        <PriceGraph evaluation={okWith(rows, 5400, true)} />,
      );
      const section = container.querySelector("section.mm-price-graph")!;
      expect(section.querySelector("h2")).toHaveTextContent(
        PRICE_GRAPH_COPY.heading,
      );
      expect(section.querySelector("p.mm-price-graph-empty")?.textContent).toBe(
        UI_COPY.historyUnavailable,
      );
      expect(UI_COPY.historyUnavailable).toBe(
        "Price history temporarily unavailable",
      );
      expect(container.querySelector("svg")).toBeNull();
      unmount();
    }
  });
});

describe("colour and server-only (S2.8 T5, AC-6, AC-10)", () => {
  const COMPONENT = readFileSync(
    path.join(__dirname, "price-graph.tsx"),
    "utf8",
  );
  const MODEL = readFileSync(
    path.join(__dirname, "..", "..", "lib", "evaluation", "price-graph.ts"),
    "utf8",
  );
  const COLOUR_KEYWORDS =
    /\b(red|green|blue|white|black|gr[ae]y|yellow|orange|purple|pink|cyan|magenta|navy|teal|silver|gold)\b/i;

  test('no "use client", no hook call, no event handler prop', () => {
    expect(COMPONENT).not.toMatch(/["']use client["']/);
    expect(COMPONENT).not.toMatch(/\buse[A-Z]\w*\(/);
    expect(COMPONENT).not.toMatch(/\son[A-Z]\w*=/);
  });

  test("no literal colour in the component or the model", () => {
    for (const source of [COMPONENT, MODEL]) {
      const code = source
        .replace(/\/\/.*$/gm, "")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      expect(code).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(code).not.toMatch(/\b(rgba?|hsla?)\(/i);
      expect(code).not.toMatch(COLOUR_KEYWORDS);
    }
  });

  test("no element carries a fill or stroke colour attribute", () => {
    for (const [, rows, asking] of NAMES) {
      const { container, unmount } = render(
        <PriceGraph evaluation={okWith(rows, asking)} />,
      );
      for (const el of container.querySelectorAll("*")) {
        expect(el.hasAttribute("fill"), el.outerHTML).toBe(false);
        expect(el.hasAttribute("stroke"), el.outerHTML).toBe(false);
        expect(el.getAttribute("style") ?? "").not.toMatch(/color|fill|stroke/);
      }
      unmount();
    }
  });
});

/** The real formatter, for expected strings (the mock wraps it). */
function formatCentsOriginal(cents: number): string {
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `$${dollars}.${(abs % 100).toString().padStart(2, "0")}`;
}

// --- S2.9 T10 (AC-2; S2.8d8): the graph in CAD, geometry unchanged ---------
describe("the graph in CAD (S2.9 T10)", () => {
  const RATE = { rateE4: 14371, date: "2026-10-09" };
  const withCurrency = (
    evaluation: OkEvaluation,
    price: "usd" | "cad",
    askingAmountCents: number,
  ): OkEvaluation =>
    ({
      ...evaluation,
      currency: {
        price,
        display: "cad",
        rate: RATE,
        askingAmountCents,
        rateUnavailable: false,
      },
    }) as OkEvaluation;
  const paths = (container: HTMLElement) =>
    [...container.querySelectorAll("path, line")].map(
      (p) =>
        p.getAttribute("d") ??
        `${p.getAttribute("y1")} ${p.getAttribute("y2")}`,
    );

  test("typed CA$77.60 (engine 5400): name, labels and legend in CA$; every path as in USD", () => {
    const cad = render(
      <PriceGraph
        evaluation={withCurrency(okWith(RISING, 5400), "cad", 7760)}
      />,
    );
    expect(
      screen.getByRole("img", {
        name: "Price history, Sep 10 to Oct 9: low CA$71.86, high CA$92.69, latest CA$92.69. Your price CA$77.60.",
      }),
    ).toBeInTheDocument();
    const labels = [
      ...cad.container.querySelectorAll(".mm-price-graph-label"),
    ].map((l) => l.textContent);
    expect(labels).toEqual(["CA$92.69", "CA$71.86"]);
    expect(
      cad.container.querySelector(".mm-price-graph-legend"),
    ).toHaveTextContent("Your price CA$77.60");
    const cadPaths = paths(cad.container);
    cad.unmount();
    const usd = render(<PriceGraph evaluation={okWith(RISING, 5400)} />);
    expect(cadPaths).toEqual(paths(usd.container));
  });

  test("typed CA$100.00 (engine 6958) echoes CA$100.00, never 6958 converted back (CA$99.99)", () => {
    const { container } = render(
      <PriceGraph
        evaluation={withCurrency(okWith(RISING, 6958), "cad", 10000)}
      />,
    );
    expect(container.querySelector(".mm-price-graph-legend")).toHaveTextContent(
      "Your price CA$100.00",
    );
    expect(
      container.querySelector("svg[role=img]")!.getAttribute("aria-label"),
    ).toMatch(/Your price CA\$100\.00\.$/);
  });

  test("a USD price shown in CAD: the legend is 5400 converted (7760.34 → CA$77.60)", () => {
    const { container } = render(
      <PriceGraph
        evaluation={withCurrency(okWith(RISING, 5400), "usd", 5400)}
      />,
    );
    expect(container.querySelector(".mm-price-graph-legend")).toHaveTextContent(
      "Your price CA$77.60",
    );
  });

  test("money() is still the only formatting call site", () => {
    const source = readFileSync(
      path.join(__dirname, "price-graph.tsx"),
      "utf8",
    );
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(code.match(/formatCents\(/g)).toHaveLength(1);
    expect(code.match(/formatMoney\(/g)).toHaveLength(2);
    const body = code.slice(
      code.indexOf("function money("),
      code.indexOf("function askingAmount("),
    );
    expect(body.match(/formatCents\(|formatMoney\(/g)).toHaveLength(3);
    expect(code.match(/\bmoney\(/g)!.length).toBeGreaterThan(3);
  });
});

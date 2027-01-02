// S13.1 T10 (AC-5, AC-7, AC-8, AC-11): the retailer links in the result
// panel. With a retailer configured the block is in every computed panel,
// byte-identical whatever the recommendation; with none configured it is in
// no panel; and it is never in a message panel.
import {
  INSUFFICIENT_EVALUATION,
  listEvaluation,
  type OkEvaluation,
} from "@/lib/__fixtures__/list-entries";
import { RETAILER_COPY } from "@/lib/copy/retailers";
import type { Evaluation } from "@/lib/evaluation/build-evaluation";
import { NO_AFFILIATES, type RetailerConfig } from "@/lib/retailers/types";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { ResultView } from "./result-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams("price=33.40"),
}));
vi.mock("./actions", () => ({
  logRecommendation: vi.fn(() => new Promise<never>(() => {})),
}));

const BASE = "https://tcgplayer.pxf.io/c/1234567/7654321/21018";
const TCGPLAYER: RetailerConfig = { tcgplayerLinkBase: BASE, ckPartner: null };
const BOTH: RetailerConfig = {
  tcgplayerLinkBase: BASE,
  ckPartner: "moxmarket",
};
const TAGGED = `${BASE}?u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F240035`;

function withProductId(evaluation: OkEvaluation): OkEvaluation {
  return {
    ...evaluation,
    printing: { ...evaluation.printing, tcgplayer_id: 240035 },
  };
}
const PANELS: [string, OkEvaluation][] = [
  ["buy", withProductId(listEvaluation())],
  ["fair", withProductId(listEvaluation({ recommendation: { kind: "fair" } }))],
  [
    "wait",
    withProductId(
      listEvaluation({ recommendation: { kind: "wait", confidence: "low" } }),
    ),
  ],
  ["insufficient_data", withProductId(INSUFFICIENT_EVALUATION)],
];

function blockHtml(evaluation: Evaluation, retailers?: RetailerConfig) {
  const { container, unmount } = render(
    <ResultView evaluation={evaluation} retailers={retailers} />,
  );
  const block = container.querySelector(".mm-retailers");
  const html = block?.outerHTML ?? null;
  unmount();
  return html;
}

describe("retailer links in the result panel (T10)", () => {
  test.each(PANELS)(
    "the %s panel ends with the links block once TCGplayer is configured",
    (kind, evaluation) => {
      const { container } = render(
        <ResultView evaluation={evaluation} retailers={TCGPLAYER} />,
      );
      const panel = container.querySelector(".mm-rec-panel")!;
      expect(panel).toHaveAttribute("data-kind", kind);
      expect(panel.lastElementChild).toHaveClass("mm-retailers");
      expect(panel.querySelectorAll(".mm-retailers")).toHaveLength(1);
      const links = within(
        panel.querySelector<HTMLElement>(".mm-retailers-list")!,
      ).getAllByRole("link");
      expect(links.map((a) => a.getAttribute("href"))).toEqual([TAGGED]);
      // Below the recommendation, the disclaimer and the data, never beside the badge.
      expect(panel.querySelector(".mm-rec-head .mm-retailers")).toBeNull();
      expect(
        panel
          .querySelector(".mm-data-footer")!
          .compareDocumentPosition(panel.querySelector(".mm-retailers")!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // Last in the tab order too: after Share and Add to list.
      const focusables = [
        ...container
          .querySelector(".mm-result-grid")!
          .querySelectorAll<HTMLElement>(
            'a, button, input, [tabindex]:not([tabindex="-1"])',
          ),
      ];
      const inBlock = focusables.map((el) => !!el.closest(".mm-retailers"));
      expect(inBlock.filter(Boolean)).toHaveLength(2);
      expect(inBlock.slice(-2)).toEqual([true, true]);
    },
  );

  // Ruling mox-pr57-unset-rule = omit: the whole block, heading included.
  test.each(PANELS)(
    "the %s panel has no retailer block when nothing is configured",
    (_kind, evaluation) => {
      for (const retailers of [undefined, NO_AFFILIATES]) {
        const { container, unmount } = render(
          <ResultView evaluation={evaluation} retailers={retailers} />,
        );
        expect(container.querySelector(".mm-retailers")).toBeNull();
        expect(screen.queryByText(RETAILER_COPY.heading)).toBeNull();
        expect(container.querySelector('a[target="_blank"]')).toBeNull();
        expect(container.querySelector('a[rel~="sponsored"]')).toBeNull();
        expect(container.innerHTML).not.toMatch(/tcgplayer\.com|cardkingdom/i);
        expect(container.textContent).not.toContain(RETAILER_COPY.disclosure);
        expect(container.textContent).not.toContain(RETAILER_COPY.paidMarker);
        expect(
          container.querySelector(".mm-rec-panel")!.lastElementChild,
        ).toHaveClass("mm-data-footer");
        unmount();
      }
    },
  );

  test("configured, the link is tagged, marked and disclosed in the panel", () => {
    const { container } = render(
      <ResultView evaluation={PANELS[2][1]} retailers={TCGPLAYER} />,
    );
    const block = container.querySelector<HTMLElement>(".mm-retailers")!;
    expect(
      block.querySelectorAll('a[rel="sponsored noopener noreferrer"]'),
    ).toHaveLength(1);
    expect(within(block).getAllByText(RETAILER_COPY.paidMarker)).toHaveLength(
      1,
    );
    expect(block.querySelector(".mm-retailers-disclosure")).toHaveTextContent(
      RETAILER_COPY.disclosure,
    );
  });

  // Ruling mox-pr57-card-kingdom = tcg-only.
  test.each(PANELS)(
    "the %s panel shows TCGplayer only, even with both identifiers handed in",
    (_kind, evaluation) => {
      const both = blockHtml(evaluation, BOTH);
      expect(both).toBe(blockHtml(evaluation, TCGPLAYER));
      expect(both).not.toMatch(/cardkingdom|Card Kingdom|data-retailer="ck"/i);
      expect(
        blockHtml(evaluation, { tcgplayerLinkBase: null, ckPartner: "mox" }),
      ).toBeNull();
    },
  );

  // Ruling mox-pr57-wait-rule = identical.
  test.each([
    ["TCGplayer configured", TCGPLAYER],
    ["both identifiers", BOTH],
  ])(
    "%s: the block is byte-identical for Buy, Fair, Wait and insufficient data (S13.1d5)",
    (_label, retailers) => {
      const blocks = PANELS.map(([, evaluation]) =>
        blockHtml(evaluation, retailers),
      );
      expect(blocks[0]).not.toBeNull();
      expect(new Set(blocks).size).toBe(1);
    },
  );

  test("nothing configured: absent alike for Buy, Fair, Wait and insufficient data", () => {
    expect(PANELS.map(([, evaluation]) => blockHtml(evaluation))).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  test("the foil finish of the same printing gets the same product link", () => {
    const foil = blockHtml(
      withProductId(listEvaluation({ requestedFinish: "foil" })),
      TCGPLAYER,
    );
    expect(foil).not.toBeNull();
    expect(foil).toBe(blockHtml(PANELS[0][1], TCGPLAYER));
  });

  test.each<Evaluation>([
    { status: "error" },
    { status: "not_found" },
    { status: "ambiguous" },
    { status: "invalid" },
    { status: "currency_unavailable" },
  ] as Evaluation[])("the $status panel has no retailer link", (evaluation) => {
    const { container } = render(
      <ResultView evaluation={evaluation} retailers={BOTH} />,
    );
    expect(container.querySelector(".mm-retailers")).toBeNull();
    expect(container.querySelector('a[target="_blank"]')).toBeNull();
    expect(container.textContent).not.toContain(RETAILER_COPY.disclosure);
  });
});

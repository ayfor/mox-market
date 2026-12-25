// S13.1 T10 (AC-5, AC-7, AC-8): the retailer links in the result panel. The
// block is in every computed panel, byte-identical whatever the
// recommendation, and in no message panel.
import {
  INSUFFICIENT_EVALUATION,
  listEvaluation,
  type OkEvaluation,
} from "@/lib/__fixtures__/list-entries";
import { RETAILER_COPY } from "@/lib/copy/retailers";
import type { Evaluation } from "@/lib/evaluation/build-evaluation";
import type { RetailerConfig } from "@/lib/retailers/types";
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

const BOTH: RetailerConfig = {
  tcgplayerLinkBase: "https://tcgplayer.pxf.io/c/1234567/7654321/21018",
  cardKingdomPartner: "moxmarket",
};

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
    "the %s panel ends with the links block",
    (kind, evaluation) => {
      const { container } = render(<ResultView evaluation={evaluation} />);
      const panel = container.querySelector(".mm-rec-panel")!;
      expect(panel).toHaveAttribute("data-kind", kind);
      expect(panel.lastElementChild).toHaveClass("mm-retailers");
      const links = within(
        panel.querySelector<HTMLElement>(".mm-retailers-list")!,
      ).getAllByRole("link");
      expect(links.map((a) => a.getAttribute("href"))).toEqual([
        "https://www.tcgplayer.com/product/240035",
        "https://www.cardkingdom.com/catalog/search?search=header&filter%5Bname%5D=Esper+Sentinel",
      ]);
      // Below the recommendation, the disclaimer and the data, never beside the badge.
      expect(panel.querySelector(".mm-rec-head .mm-retailers")).toBeNull();
      expect(
        panel
          .querySelector(".mm-data-footer")!
          .compareDocumentPosition(panel.querySelector(".mm-retailers")!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );

  test("with no configuration the links are plain: no sponsored rel, marker or disclosure", () => {
    const { container } = render(<ResultView evaluation={PANELS[0][1]} />);
    expect(container.querySelector('a[rel~="sponsored"]')).toBeNull();
    expect(screen.queryByText(RETAILER_COPY.paidMarker)).toBeNull();
    expect(container.querySelector(".mm-retailers-disclosure")).toBeNull();
  });

  test("with identifiers configured the links are tagged, marked and disclosed in the panel", () => {
    const { container } = render(
      <ResultView evaluation={PANELS[2][1]} retailers={BOTH} />,
    );
    const block = container.querySelector<HTMLElement>(".mm-retailers")!;
    expect(
      block.querySelectorAll('a[rel="sponsored noopener noreferrer"]'),
    ).toHaveLength(2);
    expect(within(block).getAllByText(RETAILER_COPY.paidMarker)).toHaveLength(
      2,
    );
    expect(block.querySelector(".mm-retailers-disclosure")).toHaveTextContent(
      RETAILER_COPY.disclosure,
    );
  });

  test.each([
    ["plain", undefined],
    ["affiliate", BOTH],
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

  test("the foil finish of the same printing gets the same product link", () => {
    expect(
      blockHtml(withProductId(listEvaluation({ requestedFinish: "foil" }))),
    ).toBe(blockHtml(PANELS[0][1]));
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

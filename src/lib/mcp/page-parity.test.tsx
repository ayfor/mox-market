// S12.1 T8 (AC-4, AC-7; brief point b): the tool says what the page shows.
// For each verdict fixture the same Evaluation is rendered by ResultView (as
// shock-notice.test.tsx renders it) and mapped by evaluate_price's mapper;
// every string the tool returns is the page's text, read from the DOM, so
// none is rebuilt by hand. The Share button is replaced by an anchor that
// shows the href ResultView hands it; the tool's url is that href on the
// live origin.
import { CONFIDENCE_LABELS, KIND_LABELS } from "@/lib/copy/result-labels";
import {
  buildEvaluation,
  type EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ResultView } from "../../app/[card]/result-view";
import {
  evaluationDepsOf,
  VERDICTS,
  type VerdictFixture,
} from "./__fixtures__/verdicts";
import { MCP_SITE_ORIGIN } from "./consts";
import { okResult } from "./map-evaluation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams("price=54"),
}));

// As result-view.test.tsx: a pending log never settles here.
vi.mock("../../app/[card]/actions", () => ({
  logRecommendation: vi.fn(() => new Promise<never>(() => {})),
}));

vi.mock("@/components/share-action", () => ({
  ShareAction: ({ href }: { href: string }) => (
    <a className="mm-test-share" href={href}>
      Share
    </a>
  ),
}));

afterEach(cleanup);

const queryOf = (fixture: VerdictFixture): EvaluationQuery => {
  const cur = fixture.args.currency ?? "usd";
  return {
    card: fixture.args.card,
    askingPriceCents: Math.round(fixture.args.price * 100),
    finish: fixture.args.finish ?? "normal",
    finishFromUrl: fixture.args.finish !== undefined,
    printing: fixture.args.printing ?? null,
    currency: { price: cur, display: cur },
  };
};

const textOf = (root: HTMLElement, selector: string) =>
  root.querySelector(selector)?.textContent ?? null;

describe("evaluate_price's strings are the page's (T8)", () => {
  test.each(VERDICTS.map((v) => [v.name, v] as const))(
    "%s",
    async (_name, fixture) => {
      const query = queryOf(fixture);
      const evaluation = await buildEvaluation(
        query,
        evaluationDepsOf(fixture),
      );
      if (evaluation.status !== "ok") throw new Error(evaluation.status);
      const { structuredContent: out } = okResult(evaluation, query.card);
      const { container } = render(
        <ResultView evaluation={evaluation} query={query} />,
      );

      expect(textOf(container, ".mm-rec-reason")).toBe(out.reason);

      const shock = out.notices.filter((n) => n.startsWith("Price moved"));
      const fallback = out.notices.filter((n) => !n.startsWith("Price moved"));
      expect(textOf(container, ".mm-rec-shock-note")).toBe(shock[0] ?? null);
      expect(textOf(container, ".mm-rec-notice")).toBe(fallback[0] ?? null);

      if (out.recommendation === "insufficient_data") {
        expect(container.querySelector(".mm-rec-badge")).toBeNull();
        expect(container.querySelector(".mm-rec-chip")).toBeNull();
      } else {
        expect(textOf(container, ".mm-rec-badge")).toBe(
          KIND_LABELS[out.recommendation],
        );
        expect(textOf(container, ".mm-rec-chip")).toBe(
          CONFIDENCE_LABELS[out.confidence!],
        );
      }
      expect(textOf(container, ".mm-data-source")).toBe(out.source);
      expect(textOf(container, ".mm-rec-disclaimer")).toBe(out.disclaimer);
      expect(
        container.querySelector(".mm-test-share")?.getAttribute("href"),
      ).toBe(out.url.slice(MCP_SITE_ORIGIN.length));
      expect(out.url.startsWith(MCP_SITE_ORIGIN + "/")).toBe(true);
    },
  );
});

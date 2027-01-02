// T10 (AC-6): the report script's pure functions.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import * as reportModule from "./test-report.mjs";

type Assertion = { status: string; title?: string; fullName?: string };
type Suite = {
  name: string;
  status?: string;
  message?: string;
  startTime?: number;
  endTime?: number;
  assertionResults: Assertion[];
};
type Report = { success?: boolean; testResults: Suite[] };
type Rendered = { markdown: string; allGreen: boolean };

const {
  featureOf,
  typeOf,
  renderReport,
  envWarnings,
  loadEnvFiles,
  parseArgs,
  renderStub,
  FEATURE_ORDER,
} = reportModule as unknown as {
  featureOf: (file: string) => string;
  typeOf: (file: string) => string;
  renderReport: (
    report: Report,
    opts: { root: string; generatedAt?: string; exitCode?: number },
  ) => Rendered;
  envWarnings: (env: Record<string, string | undefined>) => string[];
  loadEnvFiles: (root: string, mode?: string) => Record<string, string>;
  parseArgs: (argv: string[]) => { config?: string; out?: string };
  renderStub: (opts: { generatedAt?: string; exitCode?: number }) => string;
  FEATURE_ORDER: string[];
};

const ROOT = "/repo";
const passed = (title: string): Assertion => ({
  status: "passed",
  title,
  fullName: title,
});
const failed = (title: string): Assertion => ({
  status: "failed",
  title,
  fullName: title,
});
const suite = (
  file: string,
  assertions: Assertion[],
  extra: Partial<Suite> = {},
): Suite => ({
  name: `${ROOT}/${file}`,
  status: assertions.some((a) => a.status === "failed") ? "failed" : "passed",
  startTime: 0,
  endTime: 5,
  assertionResults: assertions,
  ...extra,
});
const render = (report: Report, exitCode = 0) =>
  renderReport(report, {
    root: ROOT,
    generatedAt: "2026-10-10 00:00 UTC",
    exitCode,
  });

/** S0.2's test files (S0.2d26, T20). */
const S02_TEST_FILES = [
  "src/lib/mtgjson/consts.test.ts",
  "src/lib/mtgjson/transform.test.ts",
  "src/lib/mtgjson/pipeline.test.ts",
  "src/lib/mtgjson/parse.test.ts",
  "src/lib/mtgjson/ingest.test.ts",
  "src/lib/mtgjson/report.test.ts",
  "src/lib/mtgjson/target.test.ts",
  "src/lib/mtgjson/source.test.ts",
  "src/lib/mtgjson/basis.test.ts",
  "src/lib/mtgjson/db.test.ts",
  "src/lib/mtgjson/store.int.test.ts",
  "src/lib/mtgjson/ingest.int.test.ts",
  "scripts/ingest-mtgjson-history.test.ts",
  "scripts/ingest-mtgjson-history.int.test.ts",
  "tests/contract/mtgjson-streaming.test.ts",
  "tests/contract/mtgjson-runbook.test.ts",
  // The adversarial fix round's new files (ADV.4, ADV.7, ADV.13, ADV.15).
  "src/lib/mtgjson/cli.test.ts",
  "src/lib/mtgjson/store.test.ts",
  "src/lib/mtgjson/db.int.test.ts",
  "tests/contract/mtgjson-env-order.test.ts",
] as const;

/** S0.3's new test files (T20): all F0. readme.test.ts, which T18 extends, stays F1's. */
const S03_TEST_FILES = [
  "src/lib/cron-auth.test.ts",
  "src/app/api/prices/sync-mtgjson/route.test.ts",
  "src/lib/mtgjson/sync-handler.test.ts",
  "src/lib/mtgjson/sync.test.ts",
  "src/lib/mtgjson/prisma-db.test.ts",
  "src/lib/mtgjson/sync.int.test.ts",
  "tests/contract/vercel-cron.test.ts",
  "scripts/sync-evidence.test.ts",
] as const;

/** S5.1 T17: every test file S5.1 adds, all F5's. */
const S51_TEST_FILES = [
  "prisma/recommendation-log-migration.test.ts",
  "prisma/recommendation-log-migration.int.test.ts",
  "src/lib/recommendation-log/row.test.ts",
  "src/lib/recommendation-log/write.test.ts",
  "src/lib/recommendation-log/write.int.test.ts",
  "src/lib/recommendation-log/breaker.int.test.ts",
  "src/lib/recommendation-log/log-recommendation.test.ts",
  "src/lib/recommendation-log/log-recommendation.int.test.ts",
  "src/lib/recommendation-log/types.test-d.ts",
  "src/lib/ops/limits.test.ts",
  "src/components/recommendation-logger.test.tsx",
  "src/app/[card]/render-writes-nothing.int.test.ts",
  "tests/contract/recommendation-log-pii.test.ts",
  "tests/contract/log-write-entry-points.test.ts",
] as const;

/** S5.2 T18: every test file S5.2 adds, all F5's. */
const S52_TEST_FILES = [
  "src/lib/recommendation-log/sanitize-reason.test.ts",
  "src/lib/recommendation-log/disagree.test.ts",
  "src/lib/recommendation-log/disagree.int.test.ts",
  "src/lib/recommendation-log/disagree-bucket.test.ts",
  "src/lib/session/anonymous-session.test.ts",
  "src/app/api/recommendation-log/disagree/route.test.ts",
  "src/app/api/recommendation-log/disagree/route.int.test.ts",
  "src/components/disagree-client.test.ts",
  "src/components/disagree-control.test.tsx",
  "src/components/disagree-control-css.test.ts",
  "tests/contract/disagree-reason-unread.test.ts",
] as const;

/** S12.1 T29: every test file S12.1 adds, all F12's. */
const S121_TEST_FILES = [
  "src/lib/mcp/route-guard.test.ts",
  "src/app/api/mcp/route.test.ts",
  "src/app/api/mcp/route.int.test.ts",
  "src/lib/ops/mcp-call-budget.test.ts",
  "src/lib/mcp/tools.test.ts",
  "src/lib/mcp/page-parity.test.tsx",
  "src/lib/printing-choices.test.ts",
  "src/lib/mcp/no-writes.test.ts",
  "src/lib/copy/mcp.test.ts",
  "src/lib/mcp/server.test.ts",
  "src/lib/mcp/__fixtures__/verdicts.ts",
] as const;

/** S7.1 T17: every test file S7.1 adds, all F7's. */
const S71_TEST_FILES = [
  "src/lib/copy/share.test.ts",
  "src/lib/share-href.test.ts",
  "src/lib/scryfall-named-cache.test.ts",
  "src/app/[card]/share-metadata.test.ts",
  "src/components/share-action.test.tsx",
  "src/components/share-action-css.test.ts",
] as const;

/** S6.1 T21: every test file S6.1 adds, all F6's. */
const S61_TEST_FILES = [
  "src/lib/list/entry.test.ts",
  "src/lib/list/entry.test-d.ts",
  "src/lib/list/parse.test.ts",
  "src/lib/list/store.test.ts",
  "src/lib/list/money.test.ts",
  "src/lib/list/consts.test.ts",
  "src/lib/list/no-row-id.test.ts",
  "src/lib/copy/list.test.ts",
  "src/lib/currency/money.test.ts",
  "src/app/list/page.test.tsx",
  "src/app/list/list-view.test.tsx",
  "src/components/add-to-list-action.test.tsx",
  "src/components/add-to-list-action-css.test.ts",
  "src/components/nav-count-css.test.ts",
] as const;

/** S6.2 T15: every test file S6.2 adds, all F6's. */
const S62_TEST_FILES = [
  "src/lib/list/aggregate.test.ts",
  "src/lib/list/summary-text.test.ts",
  "src/app/list/list-summary.test.tsx",
] as const;

describe("featureOf", () => {
  test.each<readonly [string, string]>([
    ["src/lib/price-history/reader.test.ts", "F0 · Price History"],
    ["src/lib/price_history.int.test.ts", "F0 · Price History"],
    ["src/app/api/prices/sync-mtgjson/route.test.ts", "F0 · Price History"],
    ["scripts/MTGJson-load.test.ts", "F0 · Price History"],
    ["src/lib/price-sync/run.test.ts", "F0 · Price History"],
    ["src/lib/recommendation/tier2.test.ts", "F3 · Market Adjustments"],
    // S3.1d14 (T19): this story's new test files map to F3.
    ["src/lib/recommendation/tiered-parity.test.ts", "F3 · Market Adjustments"],
    ["src/lib/recommendation/volatility.test.ts", "F3 · Market Adjustments"],
    ["src/lib/recommendation/shock.test.ts", "F3 · Market Adjustments"],
    // S3.2d16 (T17): this story's new test files map by their prefixes.
    [
      "src/lib/recommendation/tier2-adjustments.test.ts",
      "F3 · Market Adjustments",
    ],
    ["src/lib/evaluation/shock-tooltip.test.ts", "F2 · Live Evaluation"],
    // S3.3d6 (T14): the visible shock line's test file maps to F3.
    ["src/app/[card]/shock-notice.test.tsx", "F3 · Market Adjustments"],
    ["src/lib/classification/rules.test.ts", "F4 · Card Classification"],
    // S4.1 T14: this story's new test files map to F4 by the existing rules.
    ["src/lib/recommendation/classify.test.ts", "F4 · Card Classification"],
    ["src/components/category-chips.test.tsx", "F4 · Card Classification"],
    ["src/lib/copy/category.test.ts", "F4 · Card Classification"],
    ["src/lib/evaluation/classify-input.test-d.ts", "F4 · Card Classification"],
    ["src/lib/Category.test.ts", "F4 · Card Classification"],
    ["src/lib/recommendation-log/write.test.ts", "F5 · Recommendation Log"],
    ["src/lib/ops/digest.test.ts", "F5 · Recommendation Log"],
    ["src/app/[card]/disagree.test.tsx", "F5 · Recommendation Log"],
    // S5.1 T17: this story's new test files map to F5.
    ...S51_TEST_FILES.map((file) => [file, "F5 · Recommendation Log"] as const),
    // S5.2 T18: this story's new test files map to F5, the session module too.
    ...S52_TEST_FILES.map((file) => [file, "F5 · Recommendation Log"] as const),
    ["src/lib/session/x.test.ts", "F5 · Recommendation Log"],
    // S12.1 T29: F12's files, ahead of F5's src/lib/ops/ and F2's patterns;
    // the existing printings route and limits tests keep their features.
    ...S121_TEST_FILES.map((file) => [file, "F12 · MCP Server"] as const),
    // S7.1 T17: this story's new test files map to F7, ahead of F2's
    // src/components/ and scryfall patterns; the page and panel tests it
    // edits stay F2's.
    ...S71_TEST_FILES.map((file) => [file, "F7 · Sharing"] as const),
    // S6.1 T21: this story's new test files map to F6; the nav and result
    // view tests it edits stay F2's.
    ...S61_TEST_FILES.map((file) => [file, "F6 · List Mode"] as const),
    // S6.2 T15 (S6.2d14): this story's new test files and fixture map to F6.
    ...S62_TEST_FILES.map((file) => [file, "F6 · List Mode"] as const),
    ["src/lib/__fixtures__/list-summary.ts", "F6 · List Mode"],
    ["src/components/nav-bar.test.tsx", "F2 · Live Evaluation"],
    ["src/lib/currency/format.test.ts", "F2 · Live Evaluation"],
    ["src/components/result-actions.test.tsx", "F7 · Sharing"],
    ["src/app/[card]/result-view.test.tsx", "F2 · Live Evaluation"],
    ["src/app/[card]/page.test.tsx", "F2 · Live Evaluation"],
    ["src/app/evaluate/form.test.tsx", "F2 · Live Evaluation"],
    ["src/app/api/cards/route.test.ts", "F2 · Live Evaluation"],
    ["src/components/footer.test.tsx", "F2 · Live Evaluation"],
    ["src/lib/ui-copy.test.ts", "F2 · Live Evaluation"],
    ["src/app/page.test.tsx", "F2 · Live Evaluation"],
    // S2.2d13 (T15): this story's tests map to F2.
    ["src/lib/copy/legal.test.ts", "F2 · Live Evaluation"],
    ["src/components/site-footer.test.tsx", "F2 · Live Evaluation"],
    ["src/app/layout.test.tsx", "F2 · Live Evaluation"],
    ["src/app/sample/route.test.ts", "F2 · Live Evaluation"],
    ["tests/contract/site-footer.test.ts", "F2 · Live Evaluation"],
    ["tests/helpers/attribution-spec.test.ts", "F2 · Live Evaluation"],
    // S2.14 T10 (S2.14d10): the 404 page's test files map to F2.
    ["src/app/not-found.test.tsx", "F2 · Live Evaluation"],
    ["src/app/not-found-lazy.test.tsx", "F2 · Live Evaluation"],
    ["src/lib/copy/not-found.test.ts", "F2 · Live Evaluation"],
    ["src/lib/recommendation/params.test.ts", "F1 · Recommendation Engine"],
    // S1.2d12 (T21): this story's tests map to F1; no name starts with an F3 prefix.
    ["src/lib/recommendation/engine.test.ts", "F1 · Recommendation Engine"],
    ["src/lib/recommendation/bands.test.ts", "F1 · Recommendation Engine"],
    ["src/lib/recommendation/signals.test.ts", "F1 · Recommendation Engine"],
    ["src/lib/recommendation/window.test.ts", "F1 · Recommendation Engine"],
    ["src/lib/recommendation/reason.test.ts", "F1 · Recommendation Engine"],
    [
      "src/lib/recommendation/no-literals.test.ts",
      "F1 · Recommendation Engine",
    ],
    ["src/lib/recommendation/engine.test-d.ts", "F1 · Recommendation Engine"],
    ["src/lib/prisma.test.ts", "F1 · Recommendation Engine"],
    ["prisma/migrate-guard.test.ts", "F1 · Recommendation Engine"],
    ["prisma/baseline.int.test.ts", "F1 · Recommendation Engine"],
    ["scripts/test-report.test.ts", "F1 · Recommendation Engine"],
    ["src/test/environment.test.tsx", "F1 · Recommendation Engine"],
    ["tests/contract/readme.test.ts", "F1 · Recommendation Engine"],
    ["tests/helpers/local-db.test.ts", "F1 · Recommendation Engine"],
    // S1.3d10 (T22): the copy lock files under F1, the UI copy under F2.
    ["src/lib/recommendation/copy.test.ts", "F1 · Recommendation Engine"],
    ["src/lib/recommendation/copy.test-d.ts", "F1 · Recommendation Engine"],
    [
      "src/lib/recommendation/forbidden-phrases.test.ts",
      "F1 · Recommendation Engine",
    ],
    [
      "src/lib/recommendation/reason-source.test.ts",
      "F1 · Recommendation Engine",
    ],
    ["tests/contract/copy-lock.test.ts", "F1 · Recommendation Engine"],
    ["src/lib/recommendation/ui-copy.test.ts", "F2 · Live Evaluation"],
    // S2.1d20 (T29): this story's tests map to F2; none matches F0's
    // price-history pattern or F5's.
    ["src/lib/printings.test.ts", "F2 · Live Evaluation"],
    ["src/lib/scryfall.test.ts", "F2 · Live Evaluation"],
    ["src/lib/copy/result-labels.test.ts", "F2 · Live Evaluation"],
    ["src/lib/evaluation/result-params.test.ts", "F2 · Live Evaluation"],
    ["src/lib/evaluation/history-reader.test.ts", "F2 · Live Evaluation"],
    ["src/lib/evaluation/history-reader.test-d.ts", "F2 · Live Evaluation"],
    ["src/lib/evaluation/with-timeout.test.ts", "F2 · Live Evaluation"],
    ["src/lib/evaluation/load-market-snapshot.test.ts", "F2 · Live Evaluation"],
    ["src/lib/evaluation/build-evaluation.test.ts", "F2 · Live Evaluation"],
    ["src/lib/evaluation/staleness.test.ts", "F2 · Live Evaluation"],
    ["src/app/[card]/result-view.test.tsx", "F2 · Live Evaluation"],
    ["src/app/[card]/result-css.test.ts", "F2 · Live Evaluation"],
    ["src/app/[card]/result-slot.test.tsx", "F2 · Live Evaluation"],
    ["src/app/[card]/result-panel.test.tsx", "F2 · Live Evaluation"],
    ["src/app/[card]/client-boundary.test.ts", "F2 · Live Evaluation"],
    ["src/app/api/cards/autocomplete/route.test.ts", "F2 · Live Evaluation"],
    ["src/components/card-combobox.test.tsx", "F2 · Live Evaluation"],
    ["src/components/entry-form.test.tsx", "F2 · Live Evaluation"],
    // S2.4d14 (T21): this story's tests map to F2.
    ["src/lib/result-href.test.ts", "F2 · Live Evaluation"],
    ["src/lib/entry-submit.test.ts", "F2 · Live Evaluation"],
    ["src/app/landing-form.test.tsx", "F2 · Live Evaluation"],
    ["src/app/page.test.tsx", "F2 · Live Evaluation"],
    ["src/components/nav-bar.test.tsx", "F2 · Live Evaluation"],
    ["src/app/evaluate/evaluate-client.test.tsx", "F2 · Live Evaluation"],
    ["src/app/[card]/lookup-miss.test.tsx", "F2 · Live Evaluation"],
    ["src/lib/evaluation/lookup-miss.test.ts", "F2 · Live Evaluation"],
    ["src/lib/copy/entry-points.test.ts", "F2 · Live Evaluation"],
    ["src/types/scryfall.test-d.ts", "F2 · Live Evaluation"],
    // S2.3d11 (T17): this story's new test files map to F2.
    ["src/lib/selection-href.test.ts", "F2 · Live Evaluation"],
    ["src/components/printing-select.test.tsx", "F2 · Live Evaluation"],
    ["src/components/finish-select.test.tsx", "F2 · Live Evaluation"],
    ["src/components/selection-controls.test.tsx", "F2 · Live Evaluation"],
    // S2.5 T18: this story's new test files map to F2.
    ["src/components/mobile-css.test.ts", "F2 · Live Evaluation"],
    ["src/components/price-dock.test.tsx", "F2 · Live Evaluation"],
    // S2.6 T16: this story's new test files map to F2.
    ["src/components/legibility-css.test.ts", "F2 · Live Evaluation"],
    ["src/components/centering-css.test.ts", "F2 · Live Evaluation"],
    // S2.7 T15: this story's new test files map to F2.
    ["src/components/loading-indicator.test.tsx", "F2 · Live Evaluation"],
    ["src/components/loading-indicator-css.test.ts", "F2 · Live Evaluation"],
    // S0.1d18 (T16): this story's test files map to F0, ahead of F1's
    // prisma/ and tests/helpers/ patterns; its scratch-db unit test is F1's.
    ["prisma/price-history-migration.test.ts", "F0 · Price History"],
    ["prisma/price-history-migration.int.test.ts", "F0 · Price History"],
    ["src/lib/price-history.test.ts", "F0 · Price History"],
    ["src/lib/price-history.int.test.ts", "F0 · Price History"],
    ["src/lib/price-history.test-d.ts", "F0 · Price History"],
    ["tests/helpers/price-history-guard.int.test.ts", "F0 · Price History"],
    ["tests/helpers/scratch-db.test.ts", "F1 · Recommendation Engine"],
    // S0.2d26 (T20): every S0.2 test file maps to F0 through /mtgjson/i,
    // ahead of F1's scripts/ and tests/contract/ patterns.
    ...S02_TEST_FILES.map((file) => [file, "F0 · Price History"] as const),
    // S0.3d1 (T20): the cron guard, the cron contract and the evidence
    // harness map to F0 ahead of F1's tests/contract/ pattern.
    ...S03_TEST_FILES.map((file) => [file, "F0 · Price History"] as const),
    ["tests/contract/readme.test.ts", "F1 · Recommendation Engine"],
    ["tests/contract/dependencies.test.ts", "F1 · Recommendation Engine"],
  ])("%s → %s", (file, feature) => {
    expect(featureOf(file)).toBe(feature);
  });

  test("[card] is the literal route segment, not a character class (C3.5)", () => {
    expect(featureOf("src/app/[card]/page.test.tsx")).toBe(
      "F2 · Live Evaluation",
    );
    expect(featureOf("src/app/a/x.test.ts")).toBe("Unmapped");
    expect(featureOf("src/app/c/x.test.ts")).toBe("Unmapped");
  });

  test("only the legal copy module maps to F2, so other copy stays free for S1.3 (S2.2d13)", () => {
    expect(featureOf("src/lib/copy/reasons.test.ts")).toBe("Unmapped");
  });

  test("the committed docs/test-report.md lists S2.3's test files and has no Unmapped row (S2.3 T17)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    // An Unmapped row is a table cell: "| Unmapped |" (failure text aside).
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of [
      "src/lib/selection-href.test.ts",
      "src/components/printing-select.test.tsx",
      "src/components/finish-select.test.tsx",
      "src/components/selection-controls.test.tsx",
    ]) {
      expect(report).toContain(file);
    }
  });

  test("the committed docs/test-report.md lists S2.6's test files under F2 and has no Unmapped row (S2.6 T16)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of [
      "src/components/legibility-css.test.ts",
      "src/components/centering-css.test.ts",
    ]) {
      expect(report, file).toContain(`| \`${file}\` | F2 · Live Evaluation |`);
    }
  });

  test("the committed docs/test-report.md lists S2.7's test files under F2 and has no Unmapped row (S2.7 T15)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of [
      "src/components/loading-indicator.test.tsx",
      "src/components/loading-indicator-css.test.ts",
    ]) {
      expect(report, file).toContain(`| \`${file}\` | F2 · Live Evaluation |`);
    }
  });

  test("the committed docs/test-report.md lists S0.4's test files under F0 and has no Unmapped row (S0.4)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of [
      "prisma/rls-legacy-tables-migration.test.ts",
      "prisma/rls-legacy-tables-migration.int.test.ts",
      "prisma/rls-guard.int.test.ts",
      "src/app/api/prices/history/route.int.test.ts",
    ]) {
      expect(report, file).toContain(`| \`${file}\` | F0 · Price History |`);
    }
  });

  test("the committed docs/test-report.md lists S0.1's test files and has no Unmapped row (S0.1 T16)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of [
      "prisma/price-history-migration.test.ts",
      "prisma/price-history-migration.int.test.ts",
      "src/lib/price-history.test.ts",
      "src/lib/price-history.int.test.ts",
      "src/lib/price-history.test-d.ts",
      "tests/helpers/price-history-guard.int.test.ts",
      "tests/helpers/scratch-db.test.ts",
    ]) {
      expect(report).toContain(file);
    }
  });

  test("the committed docs/test-report.md lists S0.2's test files under F0 and has no Unmapped row (S0.2 T20)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of S02_TEST_FILES) {
      expect(report, file).toContain(`| \`${file}\` | F0 · Price History |`);
    }
  });

  test("the committed docs/test-report.md lists S0.3's test files under F0 and has no Unmapped row (S0.3 T20)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of S03_TEST_FILES) {
      expect(report, file).toContain(`| \`${file}\` | F0 · Price History |`);
    }
  });

  test("the committed docs/test-report.md lists S5.1's and S5.2's test files under F5 and has no Unmapped row (S5.1 T17, S5.2 T18)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of [...S51_TEST_FILES, ...S52_TEST_FILES]) {
      expect(report, file).toContain(
        `| \`${file}\` | F5 · Recommendation Log |`,
      );
    }
  });

  test("the committed docs/test-report.md lists S7.1's test files under F7 (S7.1 T17)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of S71_TEST_FILES) {
      expect(report, file).toContain(`| \`${file}\` | F7 · Sharing |`);
    }
  });

  test("the committed docs/test-report.md lists S6.1's test files under F6 (S6.1 T21)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of S61_TEST_FILES) {
      expect(report, file).toContain(`| \`${file}\` | F6 · List Mode |`);
    }
  });

  test("the committed docs/test-report.md lists S6.2's test files under F6 (S6.2 T15)", () => {
    const report = readFileSync(
      path.join(__dirname, "..", "docs", "test-report.md"),
      "utf8",
    );
    expect(report).not.toMatch(/\|\s*Unmapped\s*\|/);
    for (const file of S62_TEST_FILES) {
      expect(report, file).toContain(`| \`${file}\` | F6 · List Mode |`);
    }
  });

  test("an unknown path is Unmapped", () => {
    expect(featureOf("src/lib/throttle.test.ts")).toBe("Unmapped");
    expect(featureOf("")).toBe("Unmapped");
  });

  test("Windows separators map like POSIX ones", () => {
    expect(featureOf("src\\lib\\recommendation\\params.test.ts")).toBe(
      "F1 · Recommendation Engine",
    );
  });
});

describe("typeOf", () => {
  test.each([
    ["prisma/baseline.int.test.ts", "integration"],
    ["src/app/x.int.test.tsx", "integration"],
    ["src/test/environment.test.tsx", "component"],
    ["src/lib/recommendation/params.test.ts", "unit"],
    ["src/lib/recommendation/types.test-d.ts", "unit"],
  ])("%s → %s", (file, type) => {
    expect(typeOf(file)).toBe(type);
  });
});

describe("renderReport", () => {
  test("lists features in the order F0, F1, F2, F3, F4, F5, F6, F7, F12, Unmapped", () => {
    expect(FEATURE_ORDER).toEqual([
      "F0 · Price History",
      "F1 · Recommendation Engine",
      "F2 · Live Evaluation",
      "F3 · Market Adjustments",
      "F4 · Card Classification",
      "F5 · Recommendation Log",
      "F6 · List Mode",
      "F7 · Sharing",
      "F12 · MCP Server",
      "Unmapped",
    ]);
    const files = [
      "src/lib/mcp/tools.test.ts",
      "src/lib/throttle.test.ts",
      "src/components/share-action.test.tsx",
      "src/lib/list/store.test.ts",
      "src/lib/recommendation-log/a.test.ts",
      "src/lib/classification/a.test.ts",
      "src/lib/recommendation/trend.test.ts",
      "src/components/a.test.tsx",
      "src/lib/recommendation/params.test.ts",
      "src/lib/price-history/a.test.ts",
    ];
    const { markdown, allGreen } = render({
      success: true,
      testResults: files.map((f) => suite(f, [passed("ok")])),
    });
    expect(allGreen).toBe(true);
    const byFeature = markdown
      .split("## By feature")[1]
      .split("## By test type")[0];
    const order = FEATURE_ORDER.map((name) => byFeature.indexOf(`| ${name} |`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(markdown).toContain("✅ All green");
    expect(markdown).not.toContain("❌");
  });

  test("an Unmapped row appears whenever a file is unmapped, and only then", () => {
    const mapped = render({
      success: true,
      testResults: [
        suite("src/lib/recommendation/params.test.ts", [passed("a")]),
      ],
    });
    expect(mapped.markdown).not.toContain("| Unmapped |");
    const unmapped = render({
      success: true,
      testResults: [suite("src/lib/throttle.test.ts", [passed("a")])],
    });
    expect(unmapped.markdown).toContain(
      "| Unmapped | 1 | 1 | 1 | 0 | 0 | ✅ |",
    );
  });

  test("a failed assertion renders ❌ and names the test under Failures", () => {
    const { markdown, allGreen } = render(
      {
        success: false,
        testResults: [
          suite("src/lib/recommendation/params.test.ts", [
            passed("a"),
            failed("b is red"),
          ]),
        ],
      },
      1,
    );
    expect(allGreen).toBe(false);
    expect(markdown).toContain("❌ Failures present");
    expect(markdown).toContain("## ❌ Failures");
    expect(markdown).toContain("  - b is red");
  });

  test("a failed suite with zero assertions renders ❌ and a Failures entry (C3.2)", () => {
    const { markdown, allGreen } = render({
      testResults: [
        {
          name: `${ROOT}/src/lib/recommendation/broken.test.ts`,
          status: "failed",
          message: "Failed to load url ./missing\n    at stack",
          assertionResults: [],
        },
      ],
    });
    expect(allGreen).toBe(false);
    expect(markdown).toContain("❌ Failures present");
    expect(markdown).not.toContain("✅ All green");
    expect(markdown).toContain("- `src/lib/recommendation/broken.test.ts`");
    expect(markdown).toContain(
      "  - suite failed: Failed to load url ./missing",
    );
    expect(markdown).not.toContain("at stack");
  });

  test("report.success === false alone is not green", () => {
    const { allGreen, markdown } = render({
      success: false,
      testResults: [
        suite("src/lib/recommendation/params.test.ts", [passed("a")]),
      ],
    });
    expect(allGreen).toBe(false);
    expect(markdown).toContain("## ❌ Failures");
  });

  test("a non-zero vitest exit alone is not green (typecheck or unhandled errors)", () => {
    const { allGreen, markdown } = render(
      {
        success: true,
        testResults: [
          suite("src/lib/recommendation/params.test.ts", [passed("a")]),
        ],
      },
      1,
    );
    expect(allGreen).toBe(false);
    expect(markdown).toContain("vitest exit 1");
  });

  test("an empty report is green only when vitest itself succeeded", () => {
    expect(render({ success: true, testResults: [] }).allGreen).toBe(true);
    expect(render({ testResults: [] }, 1).allGreen).toBe(false);
  });

  test("skipped assertions are counted in the Skipped column", () => {
    const { markdown } = render({
      success: true,
      testResults: [
        suite("prisma/baseline.int.test.ts", [
          { status: "skipped", title: "deploys" },
          { status: "pending", title: "diffs" },
        ]),
      ],
    });
    expect(markdown).toContain(
      "| F1 · Recommendation Engine | 1 | 2 | 0 | 0 | 2 | ✅ |",
    );
    expect(markdown).toContain("| integration | 1 | 2 |");
  });

  test("the stub says vitest produced no results", () => {
    const stub = renderStub({ generatedAt: "x", exitCode: 2 });
    expect(stub).toContain("# Mox Market — Test Report");
    expect(stub).toContain("vitest produced no results (exit 2)");
    expect(stub).not.toContain("All green");
  });
});

describe("envWarnings", () => {
  test("warns on a missing POSTGRES_PRISMA_URL, not DATABASE_URL", () => {
    const warnings = envWarnings({});
    expect(warnings.some((w) => w.includes("POSTGRES_PRISMA_URL"))).toBe(true);
    expect(warnings.some((w) => w.includes("DATABASE_URL"))).toBe(false);
  });

  test("is quiet when both database URLs are set", () => {
    expect(
      envWarnings({
        POSTGRES_PRISMA_URL:
          "postgresql://postgres:postgres@localhost:5432/mox_market",
        POSTGRES_URL_NON_POOLING:
          "postgresql://postgres:postgres@localhost:5432/mox_market",
      }),
    ).toEqual([]);
  });
});

// ADV.7: the script reads env files exactly as vitest.config.mts does.
describe("loadEnvFiles", () => {
  const URL = "postgresql://postgres:postgres@localhost:5432/mox_market";

  function inTempDir(files: Record<string, string>) {
    const dir = mkdtempSync(path.join(tmpdir(), "mox-report-env-"));
    for (const [name, body] of Object.entries(files))
      writeFileSync(path.join(dir, name), body);
    return {
      env: loadEnvFiles(dir),
      done: () => rmSync(dir, { recursive: true, force: true }),
    };
  }

  test("a quoted value with an inline comment loads the bare value, and `export` lines load", () => {
    const { env, done } = inTempDir({
      ".env": [
        `MOX_REPORT_PROBE_URL="${URL}" # local`,
        "export MOX_REPORT_PROBE_X=1",
        "MOX_REPORT_PROBE_SINGLE='a b' # note",
        "# MOX_REPORT_PROBE_COMMENTED=1",
      ].join("\n"),
    });
    try {
      expect(env.MOX_REPORT_PROBE_URL).toBe(URL);
      expect(env.MOX_REPORT_PROBE_X).toBe("1");
      expect(env["export MOX_REPORT_PROBE_X"]).toBeUndefined();
      expect(env.MOX_REPORT_PROBE_SINGLE).toBe("a b");
      expect(env.MOX_REPORT_PROBE_COMMENTED).toBeUndefined();
    } finally {
      done();
    }
  });

  test("reads .env.local and .env.test like Vitest does, later files winning", () => {
    const { env, done } = inTempDir({
      ".env": "MOX_REPORT_PROBE_A=env\nMOX_REPORT_PROBE_B=env\n",
      ".env.local": "MOX_REPORT_PROBE_A=local\n",
      ".env.test": "MOX_REPORT_PROBE_B=test\n",
    });
    try {
      expect(env.MOX_REPORT_PROBE_A).toBe("local");
      expect(env.MOX_REPORT_PROBE_B).toBe("test");
    } finally {
      done();
    }
  });

  test("an exported variable wins over the file", () => {
    process.env.MOX_REPORT_PROBE_EXPORTED = "shell";
    const { env, done } = inTempDir({
      ".env": "MOX_REPORT_PROBE_EXPORTED=file\n",
    });
    try {
      expect(env.MOX_REPORT_PROBE_EXPORTED).toBe("shell");
    } finally {
      delete process.env.MOX_REPORT_PROBE_EXPORTED;
      done();
    }
  });

  test("never writes process.env", () => {
    const { done } = inTempDir({ ".env": "MOX_REPORT_PROBE_LEAK=1\n" });
    try {
      expect(process.env.MOX_REPORT_PROBE_LEAK).toBeUndefined();
    } finally {
      done();
    }
  });

  test("envWarnings over the loaded files is quiet when .env sets both URLs with comments", () => {
    const { env, done } = inTempDir({
      ".env": `POSTGRES_PRISMA_URL="${URL}" # pooled\nPOSTGRES_URL_NON_POOLING="${URL}" # direct\n`,
    });
    try {
      expect(envWarnings(env)).toEqual([]);
    } finally {
      done();
    }
  });
});

describe("parseArgs", () => {
  test("reads --config and --out in both forms", () => {
    expect(parseArgs([])).toEqual({ config: undefined, out: undefined });
    expect(parseArgs(["--config", "a.mts", "--out=b.md"])).toEqual({
      config: "a.mts",
      out: "b.md",
    });
  });

  test("refuses unknown arguments and a flag without a value", () => {
    expect(() => parseArgs(["--watch"])).toThrow("unknown argument: --watch");
    expect(() => parseArgs(["--out"])).toThrow("--out needs a value");
  });
});

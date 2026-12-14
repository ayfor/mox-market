// S6.1 T14 (AC-3, AC-7; S6.1d12; C4.05): the /list page is a noindex
// server shell with the heading, Check another card and the list, with the
// recommendation disclaimer in F6's slot (under the panel when it shows,
// under the rows otherwise); rendering it and mounting the list with stored
// entries calls no Scryfall client and runs no evaluation.
// S6.2 T14 (AC-8; S6.2d10, Deviation 2): the disclaimer is now rendered by
// the list after hydration, so the server HTML holds none; with the
// canonical list stored the panel shows and still nothing is fetched.
import {
  BUY_EVALUATION,
  BUY_EVALUATION_328,
  CAD_EVALUATION,
  storedList,
} from "@/lib/__fixtures__/list-entries";
import { CANONICAL } from "@/lib/__fixtures__/list-summary";
import { RECOMMENDATION_DISCLAIMER } from "@/lib/copy/legal";
import { LIST_COPY } from "@/lib/copy/list";
import { LIST_STORAGE_KEY } from "@/lib/list/consts";
import { listEntryOf } from "@/lib/list/entry";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ListPage, { metadata } from "./page";

const calls = vi.hoisted(() => ({
  getCardByName: vi.fn(),
  getAllPrintings: vi.fn(),
  namedLookup: vi.fn(),
  buildEvaluation: vi.fn(),
}));
vi.mock("@/lib/scryfall", async (original) => ({
  ...(await original<object>()),
  getCardByName: calls.getCardByName,
  getAllPrintings: calls.getAllPrintings,
}));
vi.mock("@/lib/scryfall-named-cache", async (original) => ({
  ...(await original<object>()),
  namedLookup: calls.namedLookup,
}));
vi.mock("@/lib/evaluation/build-evaluation", async (original) => ({
  ...(await original<object>()),
  buildEvaluation: calls.buildEvaluation,
}));
vi.mock("../currency-rate", () => ({
  readPreference: async () => null,
  todaysRate: () => Promise.resolve(null),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/list",
}));

const ENTRIES = [
  listEntryOf(BUY_EVALUATION, "Esper Sentinel"),
  listEntryOf(BUY_EVALUATION_328),
  listEntryOf(CAD_EVALUATION),
];

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  window.localStorage.setItem(LIST_STORAGE_KEY, storedList(ENTRIES));
  fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  for (const fn of Object.values(calls)) fn.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

async function renderPage() {
  const tree = await ListPage();
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(tree);
  });
  return result;
}

describe("/list (T14)", () => {
  test("metadata: the title and noindex, nofollow", () => {
    expect(metadata).toEqual({
      title: "Your list",
      robots: { index: false, follow: false },
    });
  });

  test("the nav with List active, the heading, Check another card, then the panel, the disclaimer and the rows (PR #42 review S62-SPEC-2)", async () => {
    const { container } = await renderPage();
    const listTab = container.querySelector('.mm-nav-links [href="/list"]');
    expect(listTab).toHaveAttribute("aria-selected", "true");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(LIST_COPY.heading);
    expect(heading).toHaveAttribute("tabindex", "-1");
    const another = screen.getByRole("link", { name: LIST_COPY.checkAnother });
    expect(another).toHaveAttribute("href", "/evaluate");
    const disclaimer = container.querySelector("p.mm-list-disclaimer")!;
    expect(disclaimer.textContent).toBe(RECOMMENDATION_DISCLAIMER);
    // Siblings, not ancestors: `.mm-list` contains the disclaimer, so a
    // comparison against it passes in any order (PR #42 review S62-SPEC-2).
    const after = (a: Node, b: Node) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const panel = container.querySelector("section.mm-list-summary")!;
    const rows = container.querySelector("ul.mm-list-rows")!;
    expect(panel).not.toBeNull();
    expect(after(another, panel)).toBe(true);
    expect(after(panel, disclaimer)).toBe(true);
    expect(after(disclaimer, rows)).toBe(true);
    expect(container.querySelectorAll("p.mm-list-disclaimer")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  test("one priced entry: no panel, the rows, then the disclaimer (PR #42 review S62-SPEC-2)", async () => {
    window.localStorage.setItem(
      LIST_STORAGE_KEY,
      storedList(ENTRIES.slice(0, 1)),
    );
    const { container } = await renderPage();
    expect(container.querySelector("section.mm-list-summary")).toBeNull();
    const rows = container.querySelector("ul.mm-list-rows")!;
    const disclaimer = container.querySelector("p.mm-list-disclaimer")!;
    expect(disclaimer.textContent).toBe(RECOMMENDATION_DISCLAIMER);
    expect(
      rows.compareDocumentPosition(disclaimer) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  test("the server HTML holds the heading and Check another card, and no disclaimer, panel or row (Deviation 2)", async () => {
    const html = renderToString(await ListPage());
    expect(html).toContain(LIST_COPY.heading);
    expect(html).toContain(LIST_COPY.checkAnother);
    expect(html).not.toContain("mm-list-disclaimer");
    expect(html).not.toContain(RECOMMENDATION_DISCLAIMER);
    expect(html).not.toContain("mm-list-summary");
    expect(html).not.toContain("mm-list-row");
  });

  test("CANONICAL stored: the panel shows; zero Scryfall calls and zero evaluations (S6.2 T14)", async () => {
    window.localStorage.setItem(LIST_STORAGE_KEY, storedList(CANONICAL));
    const { container } = await renderPage();
    expect(
      [...container.querySelectorAll(".mm-list-summary-line")].map(
        (p) => p.textContent,
      ),
    ).toEqual([
      "5 Buy, 1 Fair, 2 Wait",
      "Asking $312.00 against $338.00 market, 7.7% below",
      "2 Wait cards are $26.00 over market",
    ]);
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    fireEvent.click(container.querySelector(".mm-list-remove")!);
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const [name, fn] of Object.entries(calls)) {
      expect(fn, name).not.toHaveBeenCalled();
    }
  });

  test("zero Scryfall calls and zero evaluations with three stored entries", async () => {
    await renderPage();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const [name, fn] of Object.entries(calls)) {
      expect(fn, name).not.toHaveBeenCalled();
    }
  });

  test("Check another card leaves storage byte-identical (AC-7)", async () => {
    const before = window.localStorage.getItem(LIST_STORAGE_KEY);
    await renderPage();
    fireEvent.click(screen.getByRole("link", { name: LIST_COPY.checkAnother }));
    expect(window.localStorage.getItem(LIST_STORAGE_KEY)).toBe(before);
  });
});

// --- the static half: an AST closure scan -----------------------------------
const ROOT = path.resolve(__dirname, "..", "..", "..");
const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = `src/${spec.slice(2)}`;
  else if (spec.startsWith("."))
    base = path.posix.join(path.posix.dirname(from), spec);
  else return null;
  for (const ext of EXTENSIONS) {
    const file = base + ext;
    if (/\.[jt]sx?$/.test(file) && existsSync(path.join(ROOT, file)))
      return file;
  }
  return null;
}

function closure(entry: string): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const sf = ts.createSourceFile(
      file,
      readFileSync(path.join(ROOT, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    for (const statement of sf.statements) {
      if (
        (ts.isImportDeclaration(statement) ||
          ts.isExportDeclaration(statement)) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier)
      ) {
        const typeOnly = ts.isImportDeclaration(statement)
          ? statement.importClause?.isTypeOnly
          : statement.isTypeOnly;
        if (typeOnly) continue;
        const target = resolveSpec(file, statement.moduleSpecifier.text);
        if (target !== null) queue.push(target);
      }
    }
  }
  return [...seen];
}

describe("the import closure (T14, static)", () => {
  test.each([
    "src/app/list/page.tsx",
    "src/app/list/list-view.tsx",
    "src/app/list/list-summary.tsx",
  ])(
    "%s reaches no Scryfall client, named cache or evaluation builder",
    (entry) => {
      const files = closure(entry);
      expect(files.length).toBeGreaterThan(3);
      for (const banned of [
        "src/lib/scryfall.ts",
        "src/lib/scryfall-named-cache.ts",
        "src/lib/evaluation/build-evaluation.ts",
      ]) {
        expect(files, banned).not.toContain(banned);
      }
    },
  );

  test("self-test: the result page's closure does reach them", () => {
    const files = closure("src/app/[card]/page.tsx");
    expect(files).toContain("src/lib/scryfall-named-cache.ts");
  });
});

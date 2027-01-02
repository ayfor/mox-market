// S2.14 T4 to T9 (AC-1, AC-2, AC-3, AC-5, AC-8; points e and g): the site's
// 404 page. Its metadata is noindex; it renders the nav bar, one heading, one
// line and one link to /evaluate on /list's empty-state classes inside the
// result shell; inside RootLayout it carries the one site footer; its
// currency selector matches /list's in every rate case; it runs no
// evaluation, calls no Scryfall client and fetches nothing; and its source
// imports only existing styles and holds no literal text.
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { LIST_COPY } from "@/lib/copy/list";
import { NOT_FOUND_COPY } from "@/lib/copy/not-found";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import type React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  FOOTER_HEADING,
  readSpec,
  readSpecBlockquotes,
} from "../../tests/helpers/attribution-spec";
import RootLayout from "./layout";
import ListPage from "./list/page";
import NotFound, { metadata } from "./not-found";

const RATE = { rateE4: 14371, date: "2026-12-11" };

const state = vi.hoisted(() => ({
  preference: null as "usd" | "cad" | null,
  rate: null as { rateE4: number; date: string } | null,
  rateReads: 0,
}));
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
vi.mock("./currency-rate", () => ({
  readPreference: async () => state.preference,
  todaysRate: () => {
    state.rateReads += 1;
    return Promise.resolve(state.rate);
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/no/such-page",
}));
// The view loads through next/dynamic (./not-found-lazy), which renders
// nothing until its chunk arrives and nothing at all under
// renderToStaticMarkup. Here the wrapper is the view itself, so these tests
// see the tree a 404 server-renders; not-found-lazy.test.tsx covers the real
// dynamic load, and T22 below that the wrapper is the tree's only client
// import.
vi.mock("./not-found-lazy", async () => ({
  NotFoundLazy: (await import("./not-found-view")).default,
}));
vi.mock("next/font/local", () => ({
  default: () => ({
    variable: "font-inter",
    className: "font-inter",
    style: {},
  }),
}));

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  state.preference = null;
  state.rate = null;
  state.rateReads = 0;
  fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  for (const fn of Object.values(calls)) fn.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

async function renderTree(page: () => Promise<React.ReactElement>) {
  const tree = await page();
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(tree);
  });
  return result;
}

describe("the 404 page's metadata (S2.14 T4, AC-5)", () => {
  test("its title and noindex, nofollow", () => {
    expect(metadata).toEqual({
      title: "Page not found",
      robots: { index: false, follow: false },
    });
  });
});

describe("the 404 page (S2.14 T5, AC-1, AC-2)", () => {
  test("one heading, one line, one link to /evaluate, the nav with Evaluate active, in the result shell", async () => {
    const { container } = await renderTree(NotFound);
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(/^Page not found$/);
    expect(headings[0]).toHaveClass("mm-list-heading");
    const lines = container.querySelectorAll("p.mm-list-empty");
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toBe(
      "There is no page at this address. Check a card",
    );
    const main = container.querySelector("main")!;
    expect(main.className).toBe("mm-stage mm-list-page");
    const links = main.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/evaluate");
    expect(links[0].textContent).toBe("Check a card");
    expect(links[0].className).toBe("mm-list-empty-cta");
    expect(main.closest(".mm-app")).not.toBeNull();
    expect(container.querySelector("nav.mm-nav")).not.toBeNull();
    const evaluateTab = container.querySelector(
      '.mm-nav-links [href="/evaluate"]',
    );
    expect(evaluateTab).toHaveAttribute("aria-selected", "true");
    expect(
      container.querySelector('.mm-nav-links [href="/list"]'),
    ).toHaveAttribute("aria-selected", "false");
  });
});

describe("the 404 page inside RootLayout (S2.14 T6, AC-1)", () => {
  test("exactly one site footer, its lines equal to the spec, and no Next fallback text", async () => {
    const html = renderToStaticMarkup(
      <RootLayout>{await NotFound()}</RootLayout>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const footers = doc.querySelectorAll("footer.mm-site-footer");
    expect(footers).toHaveLength(1);
    expect(
      [...footers[0].querySelectorAll(":scope > p")].map((p) => p.textContent),
    ).toEqual(readSpecBlockquotes(readSpec(), FOOTER_HEADING));
    expect(html).not.toContain("This page could not be found");
    expect(doc.querySelector("h1")?.textContent).toBe("Page not found");
  });
});

// The Listbox's state: the button's code, and CAD's option disabled state
// and reason, read with the listbox open.
async function currencyState() {
  const button = screen.getByRole("button", { name: /^Currency/ });
  const shown = button.textContent;
  button.focus();
  await act(async () => {
    fireEvent.keyDown(button, { key: "Enter" });
  });
  await act(async () => {
    fireEvent.click(button);
  });
  const cad = screen.getByRole("option", { name: /^CAD/ });
  const options = screen.getAllByRole("option").map((o) => o.textContent);
  return {
    shown,
    options,
    cadDisabled: cad.getAttribute("aria-disabled") === "true",
    cadReason: cad.querySelector(".mm-currency-reason")?.textContent ?? null,
  };
}

describe("the 404 page's currency selector (S2.14 T7, point e)", () => {
  const CASES = [
    {
      name: "no preference, no rate",
      preference: null,
      rate: null,
      expected: {
        shown: "USD",
        options: ["USD", `CAD${CURRENCY_COPY.unavailable}`],
        cadDisabled: true,
        cadReason: CURRENCY_COPY.unavailable,
      },
    },
    {
      name: "CAD preference with a usable rate",
      preference: "cad",
      rate: RATE,
      expected: {
        shown: "CAD",
        options: ["USD", "CAD"],
        cadDisabled: false,
        cadReason: null,
      },
    },
    {
      name: "CAD preference with no rate",
      preference: "cad",
      rate: null,
      expected: {
        shown: "USD",
        options: ["USD", `CAD${CURRENCY_COPY.unavailable}`],
        cadDisabled: true,
        cadReason: CURRENCY_COPY.unavailable,
      },
    },
  ] as const;

  test.each(CASES)(
    "$name: as expected, and the same as /list",
    async ({ preference, rate, expected }) => {
      state.preference = preference;
      state.rate = rate;
      const notFound = await renderTree(NotFound);
      const onNotFound = await currencyState();
      expect(onNotFound).toEqual(expected);
      notFound.unmount();

      const list = await renderTree(ListPage);
      expect(await currencyState()).toEqual(onNotFound);
      list.unmount();
    },
  );

  test("CAD with no rate sets the provider's rate notice, as on /list", async () => {
    // rateNotice is the provider's prop; the page passes it through, so the
    // decision function's output is compared on the rendered tree's props.
    state.preference = "cad";
    state.rate = null;
    const tree = (await NotFound()) as React.ReactElement<{
      currency: string;
      rateNotice: boolean;
    }>;
    const listTree = (await ListPage()) as React.ReactElement<{
      currency: string;
      rateNotice: boolean;
    }>;
    expect(tree.props.rateNotice).toBe(true);
    expect(tree.props.currency).toBe("usd");
    expect(listTree.props.rateNotice).toBe(tree.props.rateNotice);
    expect(listTree.props.currency).toBe(tree.props.currency);
  });
});

// Next renders the root not-found tree into every page's RSC payload (the
// root layout's notFound slot), not only on a 404, so its render must add no
// read that the other pages do not already make (critique S2.14-BR-1,
// S2.14-SR1). The landing page reads the rate only for a CAD preference, so
// the 404 page does the same: a USD or no-preference visitor causes no rate
// read, and the provider gets a null rate (CAD shows unavailable on this
// page only; Deviation 1, open for Josh).
describe("the 404 page reads the rate only for a CAD preference (S2.14 T20, point g, AC-8)", () => {
  test.each([
    { preference: null, rate: RATE },
    { preference: "usd", rate: RATE },
  ] as const)(
    "preference $preference: no rate read, a null rate, USD",
    async ({ preference, rate }) => {
      state.preference = preference;
      state.rate = rate;
      const tree = (await NotFound()) as React.ReactElement<{
        currency: string;
        rate: unknown;
        rateNotice: boolean;
      }>;
      expect(state.rateReads).toBe(0);
      expect(tree.props.rate).toBeNull();
      expect(tree.props.currency).toBe("usd");
      expect(tree.props.rateNotice).toBe(false);
    },
  );

  test("preference cad: one read, as the landing page and every other page make", async () => {
    state.preference = "cad";
    state.rate = RATE;
    const tree = (await NotFound()) as React.ReactElement<{
      currency: string;
      rate: unknown;
    }>;
    expect(state.rateReads).toBe(1);
    expect(tree.props.rate).toEqual(RATE);
    expect(tree.props.currency).toBe("cad");
  });

  test("no preference with a stored rate: CAD shows unavailable here, where /list streams the rate (Deviation 1)", async () => {
    state.rate = RATE;
    await renderTree(NotFound);
    expect(await currencyState()).toEqual({
      shown: "USD",
      options: ["USD", `CAD${CURRENCY_COPY.unavailable}`],
      cadDisabled: true,
      cadReason: CURRENCY_COPY.unavailable,
    });
  });
});

// The page's three modules: the server entry, the dynamic wrapper and the
// view (Codex review on PR #51). The style and import checks cover all three.
function parse(file: string): ts.SourceFile {
  const full = path.join(process.cwd(), "src/app", file);
  return ts.createSourceFile(
    full,
    readFileSync(full, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}
function importsOf(file: ts.SourceFile): string[] {
  return file.statements
    .filter(ts.isImportDeclaration)
    .map((d) => (d.moduleSpecifier as ts.StringLiteral).text);
}
const entry = parse("not-found.tsx");
const lazy = parse("not-found-lazy.tsx");
const view = parse("not-found-view.tsx");
const sources = [entry, lazy, view];
const imports = sources.flatMap(importsOf);

describe("the 404 page evaluates nothing and writes nothing (S2.14 T8, point g, AC-8)", () => {
  test("rendering calls no Scryfall client, no evaluation and no fetch", async () => {
    window.localStorage.clear();
    await renderTree(NotFound);
    for (const [name, fn] of Object.entries(calls)) {
      expect(fn, name).not.toHaveBeenCalled();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("its imports: no Prisma, Scryfall, evaluation or engine module; its one data import is ./currency-rate", () => {
    const forbidden = [
      /^@\/lib\/prisma/,
      /^@\/lib\/scryfall/,
      /^@\/lib\/evaluation\//,
      /^@\/lib\/recommendation\//,
    ];
    for (const spec of imports) {
      for (const pattern of forbidden) {
        expect(pattern.test(spec), spec).toBe(false);
      }
    }
    const data = imports.filter(
      (spec) =>
        !spec.endsWith(".css") &&
        !spec.startsWith("@/lib/copy/") &&
        !spec.startsWith("@/components/") &&
        ![
          "next",
          "next/link",
          "next/dynamic",
          "@/lib/currency/consts",
          "./not-found-lazy",
          "./not-found-view",
        ].includes(spec),
    );
    expect(data).toEqual(["./currency-rate"]);
  });
});

describe("the 404 page uses existing styles only (S2.14 T9, AC-2, AC-3)", () => {
  const attributes: ts.JsxAttribute[] = [];
  const texts: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node)) attributes.push(node);
    if (ts.isJsxText(node) && node.text.trim() !== "") texts.push(node.text);
    if (ts.isJsxExpression(node) && node.expression) {
      const e = node.expression;
      if (
        (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) &&
        /\p{L}/u.test(e.text) &&
        !ts.isJsxAttribute(node.parent)
      ) {
        texts.push(e.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  for (const file of sources) visit(file);

  test("exactly two CSS imports, the result shell's and /list's", () => {
    expect(imports.filter((spec) => spec.endsWith(".css"))).toEqual([
      "./[card]/result.css",
      "./list/list.css",
    ]);
  });

  test("no style attribute, and every class name is an existing one", () => {
    const names = attributes.map((a) => a.name.getText());
    expect(names).not.toContain("style");
    const classNames = attributes
      .filter((a) => a.name.getText() === "className")
      .map((a) => (a.initializer as ts.StringLiteral).text);
    expect(classNames).toEqual([
      "mm-app",
      "mm-stage mm-list-page",
      "mm-list-head",
      "mm-list-heading",
      "mm-list-empty",
      "mm-list-empty-cta",
    ]);
  });

  test("no literal text: every visible string comes from a copy module", () => {
    expect(texts).toEqual([]);
    expect(NOT_FOUND_COPY.heading).toBe("Page not found");
    expect(LIST_COPY.emptyCta).toBe("Check a card");
  });
});

// Next renders the root not-found tree into every page's payload, so every
// client module and stylesheet it imports statically ships with every page:
// before this split, / downloaded 156,195 B of 404-only script and preloaded
// 22,698 B of CSS (T21, Deviation 11). The entry now imports no client
// component and no CSS; the wrapper reaches the view only through a dynamic
// import (Codex review on PR #51). T21 measures the result on built apps.
describe("the 404 page ships no client code with other pages (S2.14 T22, point g)", () => {
  test("the entry imports no component, no CSS and not the view; its one client import is the wrapper", () => {
    const specs = importsOf(entry);
    expect(specs.filter((s) => s.startsWith("@/components/"))).toEqual([]);
    expect(specs.filter((s) => s.endsWith(".css"))).toEqual([]);
    expect(specs).not.toContain("./not-found-view");
    expect(specs).toContain("./not-found-lazy");
  });

  test("the wrapper imports the view as a type only and loads it with next/dynamic", () => {
    const viewImports = lazy.statements
      .filter(ts.isImportDeclaration)
      .filter(
        (d) =>
          (d.moduleSpecifier as ts.StringLiteral).text === "./not-found-view",
      );
    expect(viewImports).toHaveLength(1);
    expect(viewImports[0].importClause?.isTypeOnly).toBe(true);
    expect(importsOf(lazy)).toContain("next/dynamic");
    expect(lazy.getFullText()).toMatch(
      /dynamic\(\(\) => import\("\.\/not-found-view"\)\)/,
    );
  });

  test("the view and the wrapper are client modules; the entry is not", () => {
    const directive = (file: ts.SourceFile) => {
      const first = file.statements[0];
      return ts.isExpressionStatement(first) &&
        ts.isStringLiteral(first.expression)
        ? first.expression.text
        : null;
    };
    expect(directive(view)).toBe("use client");
    expect(directive(lazy)).toBe("use client");
    expect(directive(entry)).toBeNull();
  });
});

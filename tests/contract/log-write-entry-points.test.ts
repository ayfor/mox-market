// S5.1 T8's source half (AC-6; S5.1d8; AGENTS.md Writes, C1.28): the log is
// written only through the Server Action. src/lib/recommendation-log/ is
// imported only by src/app/[card]/actions.ts (tests aside); actions.ts
// starts with "use server" and exports only logRecommendation; no route.ts
// and no page.tsx imports either. The functional half is
// src/app/[card]/render-writes-nothing.int.test.ts and T18.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");
const toPosix = (p: string) => p.split(path.sep).join("/");
const ACTIONS = "src/app/[card]/actions.ts";
const DISAGREE_ACTION = "src/app/[card]/disagree-action.ts";
const LOG_DIR = "src/lib/recommendation-log/";

function filesUnder(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = toPosix(path.join(dir, entry.name));
      if (entry.isDirectory()) {
        return entry.name === "generated" ? [] : filesUnder(rel);
      }
      return [rel];
    },
  );
}

const isTest = (file: string) => /\.(test|spec)(-d)?\.[cm]?[jt]sx?$/.test(file);
const isCode = (file: string) => /\.[cm]?[jt]sx?$/.test(file);
const SRC = filesUnder("src").filter((f) => isCode(f) && !isTest(f));

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    readFileSync(path.join(ROOT, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    /\.[jt]sx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

/**
 * Every runtime module specifier a file names: imports, re-exports and
 * dynamic imports. Type-only imports load nothing, so a client component
 * may name LogRequest.
 */
function specifiers(sf: ts.SourceFile): string[] {
  const specs: string[] = [];
  const visit = (node: ts.Node) => {
    const typeOnly =
      (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) ||
      (ts.isExportDeclaration(node) && node.isTypeOnly);
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      !typeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specs.push(node.moduleSpecifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return specs;
}

/** A specifier as a repo-relative path prefix, or null for a package. */
function target(from: string, spec: string): string | null {
  if (spec.startsWith("@/")) return `src/${spec.slice(2)}`;
  if (spec.startsWith(".")) return toPosix(path.join(path.dirname(from), spec));
  return null;
}

const importsLog = (file: string) =>
  specifiers(parse(file)).some(
    (s) => target(file, s)?.startsWith(LOG_DIR.slice(0, -1)) ?? false,
  );
const importsModule = (module: string) => (file: string) =>
  specifiers(parse(file)).some(
    (s) => target(file, s)?.replace(/\.tsx?$/, "") === module.slice(0, -3),
  );
const importsActions = importsModule(ACTIONS);
const importsDisagree = importsModule(DISAGREE_ACTION);

/** The exported names of a "use server" module, after checking its directive. */
function serverExports(file: string): (string | undefined)[] {
  const sf = parse(file);
  const first = sf.statements[0];
  expect(
    ts.isExpressionStatement(first) &&
      ts.isStringLiteral(first.expression) &&
      first.expression.text,
  ).toBe("use server");
  expect(
    sf.statements.filter(
      (st) => ts.isExportDeclaration(st) || ts.isExportAssignment(st),
    ),
  ).toEqual([]);
  return sf.statements.flatMap((st) => {
    const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) : undefined;
    if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return [];
    if (ts.isFunctionDeclaration(st)) return [st.name?.text];
    return ["<non-function export>"];
  });
}

describe("the log's only write entry point is the Server Action (T8, AC-6)", () => {
  test("src/lib/recommendation-log/ is imported (at runtime) only by actions.ts and disagree-action.ts outside the directory (S5.2 T12)", () => {
    const importers = SRC.filter(
      (f) => !f.startsWith(LOG_DIR) && importsLog(f),
    );
    expect(importers.sort()).toEqual([ACTIONS, DISAGREE_ACTION].sort());
  });

  test('disagree-action.ts starts with "use server" and exports only disagreeRecommendation (S5.2 T12)', () => {
    expect(serverExports(DISAGREE_ACTION)).toEqual(["disagreeRecommendation"]);
  });

  test('actions.ts starts with "use server" and exports only logRecommendation', () => {
    const sf = parse(ACTIONS);
    const first = sf.statements[0];
    expect(
      ts.isExpressionStatement(first) &&
        ts.isStringLiteral(first.expression) &&
        first.expression.text,
    ).toBe("use server");
    const exported = sf.statements.flatMap((st) => {
      const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) : undefined;
      if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return [];
      if (ts.isFunctionDeclaration(st)) return [st.name?.text];
      return ["<non-function export>"];
    });
    expect(exported).toEqual(["logRecommendation"]);
    expect(
      sf.statements.filter(
        (st) => ts.isExportDeclaration(st) || ts.isExportAssignment(st),
      ),
    ).toEqual([]);
  });

  test("no route.ts and no page.tsx imports the log or the action", () => {
    const entries = SRC.filter((f) => /\/(route\.ts|page\.tsx)$/.test(f));
    expect(entries.length).toBeGreaterThan(3);
    expect(
      entries.filter(
        (f) => importsLog(f) || importsActions(f) || importsDisagree(f),
      ),
    ).toEqual([]);
  });

  test("each action is handed to the panel by the server-side ResultView only", () => {
    expect(SRC.filter(importsActions)).toEqual([
      "src/app/[card]/result-view.tsx",
    ]);
    expect(SRC.filter(importsDisagree)).toEqual([
      "src/app/[card]/result-view.tsx",
    ]);
  });
});

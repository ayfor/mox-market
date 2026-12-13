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
const DISAGREE_ROUTE = "src/app/api/recommendation-log/disagree/route.ts";
const DISAGREE_CLIENT = "src/components/disagree-client.ts";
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
const importsDisagreeRoute = importsModule(DISAGREE_ROUTE);
const importsDisagreeClient = importsModule(DISAGREE_CLIENT);

/** Every exported name of a module: declarations and export lists. */
function exportedNames(file: string): string[] {
  const sf = parse(file);
  return sf.statements.flatMap((st) => {
    if (ts.isExportDeclaration(st) && st.exportClause) {
      return ts.isNamedExports(st.exportClause)
        ? st.exportClause.elements.map((e) => e.name.text)
        : [];
    }
    const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) : undefined;
    if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return [];
    if (ts.isFunctionDeclaration(st)) return [st.name?.text ?? "?"];
    if (ts.isVariableStatement(st)) {
      return st.declarationList.declarations.map((d) => d.name.getText(sf));
    }
    return [];
  });
}

describe("the log's only write entry point is the Server Action (T8, AC-6)", () => {
  test("src/lib/recommendation-log/ is imported (at runtime) only by actions.ts and the disagree route outside the directory (S5.2 T12)", () => {
    const importers = SRC.filter(
      (f) => !f.startsWith(LOG_DIR) && importsLog(f),
    );
    expect(importers.sort()).toEqual([ACTIONS, DISAGREE_ROUTE].sort());
  });

  test("the disagree route is a route handler, not a Server Action: no directive, POST plus 405 handlers, dynamic (S5.2 T12, Deviation 6)", () => {
    const sf = parse(DISAGREE_ROUTE);
    const first = sf.statements[0];
    const directive =
      ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression);
    expect(directive).toBe(false);
    expect(exportedNames(DISAGREE_ROUTE).sort()).toEqual(
      [
        "DELETE",
        "DISAGREE_BODY_MAX_BYTES",
        "GET",
        "HEAD",
        "OPTIONS",
        "PATCH",
        "POST",
        "PUT",
        "dynamic",
      ].sort(),
    );
    // No "use server" module anywhere names the disagree path.
    const serverModules = SRC.filter((f) =>
      /^\s*["']use server["']/.test(readFileSync(path.join(ROOT, f), "utf8")),
    );
    expect(serverModules).toEqual([ACTIONS]);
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

  test("no route.ts but the disagree route, and no page.tsx, imports the log or the action", () => {
    const entries = SRC.filter((f) => /\/(route\.ts|page\.tsx)$/.test(f));
    expect(entries.length).toBeGreaterThan(3);
    expect(
      entries.filter(
        (f) =>
          f !== DISAGREE_ROUTE &&
          (importsLog(f) || importsActions(f) || importsDisagreeRoute(f)),
      ),
    ).toEqual([]);
    expect(importsActions(DISAGREE_ROUTE)).toBe(false);
  });

  test("the log action is handed to the panel by the server-side ResultView only; the disagree route is reached only by the control's fetch", () => {
    expect(SRC.filter(importsActions)).toEqual([
      "src/app/[card]/result-view.tsx",
    ]);
    expect(SRC.filter(importsDisagreeRoute)).toEqual([]);
    expect(SRC.filter(importsDisagreeClient)).toEqual([
      "src/components/disagree-control.tsx",
    ]);
    const client = readFileSync(path.join(ROOT, DISAGREE_CLIENT), "utf8");
    expect(client).toContain(
      `"/${DISAGREE_ROUTE.replace(/^src\/app\//, "").replace(/\/route\.ts$/, "")}"`,
    );
  });
});

// S2.9 T22's source half (Writes; S2.9d7, AGENTS.md Writes): the only
// writer of reference_rates is src/lib/currency/rate-sync.ts, and it is
// reached (at runtime) only from the cron's sync-handler.ts. Every other
// module that names the table only reads it.
describe("reference_rates is written only by the cron's rate step (S2.9 T22)", () => {
  const RATE_SYNC = "src/lib/currency/rate-sync.ts";
  /** A SQL write naming the table. */
  const WRITES_TABLE =
    /INSERT\s+INTO\s+"reference_rates"|UPDATE\s+"reference_rates"|DELETE\s+FROM\s+"reference_rates"|TRUNCATE[^;]*reference_rates/i;

  test("the only source naming reference_rates beside a write is rate-sync.ts", () => {
    const naming = SRC.filter((f) =>
      /reference_rates|referenceRate\b/.test(
        readFileSync(path.join(ROOT, f), "utf8"),
      ),
    );
    const writers = naming.filter((f) => {
      const code = readFileSync(path.join(ROOT, f), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      return WRITES_TABLE.test(code);
    });
    expect(writers).toEqual([RATE_SYNC]);
    // No Prisma model access writes it either.
    for (const f of SRC) {
      const code = readFileSync(path.join(ROOT, f), "utf8");
      expect(code, f).not.toMatch(
        /\.referenceRate\.(?:create|update|upsert|delete)/,
      );
    }
    // Self-test: the pattern sees each kind of write.
    for (const sql of [
      'INSERT INTO "reference_rates"',
      'UPDATE "reference_rates" SET',
      'DELETE FROM "reference_rates"',
      "TRUNCATE reference_rates",
    ]) {
      expect(WRITES_TABLE.test(sql), sql).toBe(true);
    }
  });

  test("rate-sync.ts is imported (at runtime) only by sync-handler.ts", () => {
    const importsRateSync = importsModule(RATE_SYNC);
    expect(SRC.filter((f) => f !== RATE_SYNC && importsRateSync(f))).toEqual([
      "src/lib/mtgjson/sync-handler.ts",
    ]);
  });

  test("the readers' SQL is a SELECT only", () => {
    const reader = readFileSync(
      path.join(ROOT, "src/lib/currency/rate-reader.ts"),
      "utf8",
    );
    expect(reader).toMatch(/\$queryRaw`SELECT /);
    expect(reader).not.toMatch(/INSERT|UPDATE|DELETE|\$executeRaw/);
  });
});

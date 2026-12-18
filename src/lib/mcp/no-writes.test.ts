// S12.1 T20 (AC-8, brief point c): F12's code cannot write. An AST scan of
// every non-test module under src/lib/mcp and src/app/api/mcp, plus the
// shared printings lookup and the call budget, finds no import of a
// database client, the recommendation log, cookies, the cache, the result
// page's Server Action or React, and no "use server". The functional half is
// tools.test.ts T19 and route.int.test.ts T21.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..", "..");
const toPosix = (p: string) => p.split(path.sep).join("/");
const isTest = (f: string) => /\.(test|spec)(-d)?\.[cm]?[jt]sx?$/.test(f);

function filesUnder(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = toPosix(path.join(dir, entry.name));
      if (entry.isDirectory()) {
        return entry.name === "__fixtures__" ? [] : filesUnder(rel);
      }
      return /\.tsx?$/.test(entry.name) && !isTest(entry.name) ? [rel] : [];
    },
  );
}

const SCANNED = [
  ...filesUnder("src/lib/mcp"),
  ...filesUnder("src/app/api/mcp"),
  "src/lib/printing-choices.ts",
  "src/lib/ops/mcp-call-budget.ts",
];

/** Module specifiers that can write, set a cookie or mark a Server Action. */
const FORBIDDEN: readonly RegExp[] = [
  /^@\/lib\/prisma(\/|$)/,
  /^@\/generated\/prisma(\/|$)/,
  /^@prisma\//,
  /^@\/lib\/recommendation-log(\/|$)/,
  /^next\/headers$/,
  /^next\/cache$/,
  /^@\/app\/\[card\]\/actions$/,
  /^react$/,
  /^react-dom/,
];

/** Each forbidden import or directive in a source. */
export function writePaths(file: string, source: string): string[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const spec =
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
        ? node.moduleSpecifier.text
        : ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.ImportKeyword &&
            node.arguments[0] &&
            ts.isStringLiteral(node.arguments[0])
          ? node.arguments[0].text
          : null;
    if (spec !== null && FORBIDDEN.some((re) => re.test(spec))) {
      found.push(`${file}: imports ${spec}`);
    }
    if (
      ts.isExpressionStatement(node) &&
      ts.isStringLiteral(node.expression) &&
      node.expression.text === "use server"
    ) {
      found.push(`${file}: "use server"`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("F12 cannot write (T20, AC-8)", () => {
  test("the scan covers the route, every MCP module, the lookup and the budget", () => {
    expect(SCANNED).toEqual(
      expect.arrayContaining([
        "src/app/api/mcp/route.ts",
        "src/lib/mcp/tools.ts",
        "src/lib/mcp/server.ts",
        "src/lib/mcp/route-guard.ts",
        "src/lib/mcp/deps.ts",
        "src/lib/mcp/map-evaluation.ts",
        "src/lib/printing-choices.ts",
        "src/lib/ops/mcp-call-budget.ts",
      ]),
    );
  });

  test("self-test: each forbidden import and the directive are caught", () => {
    const sample = [
      '"use server";',
      'import { prisma } from "@/lib/prisma";',
      'import { PrismaClient } from "@/generated/prisma/client";',
      'import { PrismaPg } from "@prisma/adapter-pg";',
      'import { writeLogRow } from "@/lib/recommendation-log/write";',
      'import { cookies } from "next/headers";',
      'import { revalidatePath } from "next/cache";',
      'import { logRecommendation } from "@/app/[card]/actions";',
      'import { useState } from "react";',
      'export * from "@/lib/recommendation-log";',
      'const m = await import("@/lib/prisma");',
      'import { buildEvaluation } from "@/lib/evaluation/build-evaluation";',
    ].join("\n");
    expect(writePaths("x.ts", sample)).toEqual([
      'x.ts: "use server"',
      "x.ts: imports @/lib/prisma",
      "x.ts: imports @/generated/prisma/client",
      "x.ts: imports @prisma/adapter-pg",
      "x.ts: imports @/lib/recommendation-log/write",
      "x.ts: imports next/headers",
      "x.ts: imports next/cache",
      "x.ts: imports @/app/[card]/actions",
      "x.ts: imports react",
      "x.ts: imports @/lib/recommendation-log",
      "x.ts: imports @/lib/prisma",
    ]);
  });

  test("no scanned module imports a write path or says use server", () => {
    const offenders = SCANNED.flatMap((file) =>
      writePaths(file, readFileSync(path.join(ROOT, file), "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

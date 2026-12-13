// S5.2 T7's source half (AC-5): the reason is written once and never read.
// Outside tests, disagreeReason and disagree_reason appear only in the
// schema, 0002's migration and disagree.ts, and in disagree.ts only inside
// the updateMany call's data object. No file under src/components/ or
// src/app/ names either.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");
const NAMES = /disagreeReason|disagree_reason/;
const isTest = (file: string) => /\.(test|spec)(-d)?\.[cm]?[jt]sx?$/.test(file);
const SKIP = new Set([
  "node_modules",
  "generated",
  ".next",
  ".git",
  "coverage",
]);

function filesUnder(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory())
        return SKIP.has(entry.name) ? [] : filesUnder(rel);
      return [rel];
    },
  );
}

const DISAGREE = "src/lib/recommendation-log/disagree.ts";

describe("the disagree reason is never read back (T7, AC-5)", () => {
  test("outside tests, only the schema, 0002 and disagree.ts name it", () => {
    const naming = ["src", "prisma", "scripts"]
      .flatMap(filesUnder)
      .filter((f) => !isTest(f))
      .filter((f) => /\.(ts|tsx|mjs|js|prisma|sql)$/.test(f))
      .filter((f) => NAMES.test(readFileSync(path.join(ROOT, f), "utf8")));
    expect(naming.sort()).toEqual(
      [
        "prisma/schema.prisma",
        "prisma/migrations/0002_recommendation_log/migration.sql",
        DISAGREE,
      ].sort(),
    );
  });

  test("in disagree.ts, only inside the updateMany call's data object", () => {
    const source = readFileSync(path.join(ROOT, DISAGREE), "utf8");
    const sf = ts.createSourceFile(
      DISAGREE,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    const outside: string[] = [];
    let inside = 0;
    const insideUpdateData = (node: ts.Node): boolean => {
      for (let n: ts.Node | undefined = node; n; n = n.parent) {
        if (
          ts.isPropertyAssignment(n) &&
          n.name.getText(sf) === "data" &&
          ts.isObjectLiteralExpression(n.parent) &&
          ts.isCallExpression(n.parent.parent) &&
          ts.isPropertyAccessExpression(n.parent.parent.expression) &&
          n.parent.parent.expression.name.text === "updateMany"
        ) {
          return true;
        }
      }
      return false;
    };
    const visit = (node: ts.Node) => {
      if (
        (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
        NAMES.test(node.getText(sf))
      ) {
        if (insideUpdateData(node)) inside++;
        else
          outside.push(
            `${node.getText(sf)} at ${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`,
          );
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(outside).toEqual([]);
    expect(inside).toBe(1);
  });

  test("no file under src/components/ or src/app/ names it, tests included", () => {
    const naming = ["src/components", "src/app"]
      .flatMap(filesUnder)
      .filter((f) => !isTest(f))
      .filter((f) => NAMES.test(readFileSync(path.join(ROOT, f), "utf8")));
    expect(naming).toEqual([]);
  });
});

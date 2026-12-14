// S6.1 T2 (c) (AC-1; C4.01): no list module, list page file or the Add
// action imports S5's logger or names a log row id, read from the AST so
// comments never count.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..", "..");
const isTest = (f: string) => /\.(test|spec)(-d)?\.[cm]?[jt]sx?$/.test(f);

function codeUnder(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) return codeUnder(rel);
      return /\.tsx?$/.test(entry.name) && !isTest(entry.name) ? [rel] : [];
    },
  );
}

/** Imports of the logger and identifiers or strings naming a row id. */
function rowIdUses(file: string, source: string): string[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      /recommendation-logger|recommendation-log\//.test(
        node.moduleSpecifier.text,
      )
    ) {
      found.push(`${file}: imports ${node.moduleSpecifier.text}`);
    }
    if (
      ts.isIdentifier(node) &&
      /^(rowId|logRowId|useLogRowId)$/.test(node.text)
    ) {
      found.push(`${file}: names ${node.text}`);
    }
    if (ts.isStringLiteral(node) && /\b(rowId|logRowId)\b/.test(node.text)) {
      found.push(`${file}: string ${node.text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

const FILES = [
  ...codeUnder("src/lib/list"),
  ...codeUnder("src/app/list"),
  "src/components/add-to-list-action.tsx",
  "src/components/nav-count.tsx",
];

describe("no log row id in the list (T2 c, C4.01)", () => {
  test("self-test: the scan flags a planted import, identifier and key", () => {
    expect(
      rowIdUses(
        "x.tsx",
        'import { useLogRowId } from "@/components/recommendation-logger";\nconst rowId = 1;\nconst o = { "logRowId": 2 };',
      ),
    ).toEqual([
      "x.tsx: imports @/components/recommendation-logger",
      "x.tsx: names useLogRowId",
      "x.tsx: names rowId",
      "x.tsx: string logRowId",
    ]);
  });

  test("the scan covers the list's files", () => {
    expect(FILES).toEqual(
      expect.arrayContaining([
        "src/lib/list/store.ts",
        "src/lib/list/entry.ts",
        "src/lib/list/parse.ts",
        "src/app/list/page.tsx",
        "src/app/list/list-view.tsx",
        "src/components/add-to-list-action.tsx",
      ]),
    );
  });

  test("none of them imports the logger or names a row id", () => {
    const found = FILES.flatMap((f) =>
      rowIdUses(f, readFileSync(path.join(ROOT, f), "utf8")),
    );
    expect(found).toEqual([]);
  });
});

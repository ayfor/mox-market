// S12.1 T22 (AC-12, brief point f): F12's strings. Every MCP_COPY string is
// free of the em dash and of every forbidden phrase; S1.3's lint picks the
// module up by its glob; the server instructions are the description, a
// blank line and the three footer lines, imported, never retyped; and no
// prose literal lives in src/lib/mcp, since copy lives here.
import { MCP_INSTRUCTIONS } from "@/lib/mcp/instructions";
import { findForbiddenPhrases } from "@/lib/recommendation/forbidden-phrases";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";
import { SITE_FOOTER_LINES } from "./legal";
import { MCP_COPY } from "./mcp";

const ROOT = path.resolve(__dirname, "..", "..", "..");

/** Every string in a value, with its key path. */
function strings(value: unknown, at = ""): [string, string][] {
  if (typeof value === "string") return [[at, value]];
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) =>
      strings(v, at ? `${at}.${k}` : k),
    );
  }
  return [];
}

/** Prose literals (20 or more characters with a space) in a source. */
function proseLiterals(file: string, source: string): string[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    let text: string | null = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      text = node.text;
    } else if (
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      text = node.text;
    }
    if (text !== null && text.length >= 20 && /\s/.test(text)) {
      found.push(`${file}: "${text}"`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function mcpSources(dir = "src/lib/mcp"): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        return entry.name === "__fixtures__" ? [] : mcpSources(rel);
      }
      return /\.ts$/.test(entry.name) && !/\.test(-d)?\.tsx?$/.test(entry.name)
        ? [rel]
        : [];
    },
  );
}

describe("MCP_COPY (T22, AC-12)", () => {
  const all = strings(MCP_COPY);

  test("holds the description, both tools' titles and descriptions, and the field lines", () => {
    expect(all.map(([key]) => key)).toEqual(
      expect.arrayContaining([
        "serverDescription",
        "evaluatePriceTitle",
        "evaluatePriceDescription",
        "findPrintingsTitle",
        "findPrintingsDescription",
        "fields.card",
        "fields.price",
        "rateLimited",
      ]),
    );
  });

  test.each(all)("%s has no em dash and no forbidden phrase", (_key, text) => {
    expect(text).not.toContain("—");
    expect(findForbiddenPhrases(text)).toEqual([]);
  });

  test("the forbidden-phrase lint's glob covers src/lib/copy/mcp.ts", () => {
    const source = readFileSync(
      path.join(ROOT, "src/lib/recommendation/forbidden-phrases.test.ts"),
      "utf8",
    );
    expect(source).toContain('"../copy/**/*.{ts,tsx}"');
  });

  test("the instructions are the description, a blank line, then the three footer lines", () => {
    expect(MCP_INSTRUCTIONS).toBe(
      MCP_COPY.serverDescription + "\n\n" + SITE_FOOTER_LINES.join("\n"),
    );
    for (const line of SITE_FOOTER_LINES) {
      expect(MCP_INSTRUCTIONS).toContain(line);
    }
  });

  test("self-test: the prose scan flags a sentence and spares names, URLs and short labels", () => {
    expect(
      proseLiterals(
        "x.ts",
        [
          'const a = "Too many requests to Mox Market right now.";',
          "const b = `Request body must not exceed ${n} bytes`;",
          'const c = "https://mox-market.vercel.app";',
          'const d = "evaluate_price";',
          'const e = "Market price";',
        ].join("\n"),
      ),
    ).toEqual([
      'x.ts: "Too many requests to Mox Market right now."',
      'x.ts: "Request body must not exceed "',
    ]);
  });

  test("no module under src/lib/mcp holds a prose literal", () => {
    const files = mcpSources();
    expect(files).toEqual(
      expect.arrayContaining(["src/lib/mcp/tools.ts", "src/lib/mcp/server.ts"]),
    );
    const found = files.flatMap((file) =>
      proseLiterals(file, readFileSync(path.join(ROOT, file), "utf8")),
    );
    expect(found).toEqual([]);
  });
});

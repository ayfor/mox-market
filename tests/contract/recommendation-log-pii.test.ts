// S5.1 T3's source half (AC-4; S5.1d11): the log path reads no cookie,
// header, IP or user agent. No file under src/lib/recommendation-log/ and
// not src/app/[card]/actions.ts imports next/headers or names headers(),
// cookies(), x-forwarded-for or request.ip. The database half is T2's
// column list; the schema half is prisma/recommendation-log-migration.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");
const isTest = (file: string) => /\.(test|spec)(-d)?\.[cm]?[jt]sx?$/.test(file);

/** The log path's source files (tests aside). */
const LOG_FILES = [
  ...readdirSync(path.join(ROOT, "src/lib/recommendation-log"))
    .filter((f) => /\.tsx?$/.test(f) && !isTest(f))
    .map((f) => `src/lib/recommendation-log/${f}`),
  "src/app/[card]/actions.ts",
];

/** What would read a person: imports and names, comments stripped. */
function piiReads(source: string): string[] {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const found: string[] = [];
  if (/from\s+["']next\/headers["']/.test(code)) found.push("next/headers");
  if (/\bheaders\s*\(/.test(code)) found.push("headers()");
  if (/\bcookies\s*\(/.test(code)) found.push("cookies()");
  if (/x-forwarded-for/i.test(code)) found.push("x-forwarded-for");
  if (/\brequest\.ip\b|\.ip\b/.test(code)) found.push("request.ip");
  if (/user-agent|userAgent/i.test(code)) found.push("user agent");
  return found;
}

describe("the log path reads no PII (T3, AC-4)", () => {
  test("the scan sees the writer, the row mapper, the entry point and the action", () => {
    expect(LOG_FILES).toEqual(
      expect.arrayContaining([
        "src/lib/recommendation-log/write.ts",
        "src/lib/recommendation-log/row.ts",
        "src/lib/recommendation-log/log-recommendation.ts",
        "src/app/[card]/actions.ts",
      ]),
    );
  });

  test.each(LOG_FILES)(
    "%s reads no cookie, header, IP or user agent",
    (file) => {
      expect(piiReads(readFileSync(path.join(ROOT, file), "utf8"))).toEqual([]);
    },
  );

  test("self-test: each read is flagged", () => {
    expect(
      piiReads(
        [
          'import { cookies, headers } from "next/headers";',
          "const h = await headers();",
          "const c = await cookies();",
          'const ip = h.get("x-forwarded-for");',
          "const other = request.ip;",
          'const ua = h.get("user-agent");',
          "// headers() in a comment is ignored",
        ].join("\n"),
      ),
    ).toEqual([
      "next/headers",
      "headers()",
      "cookies()",
      "x-forwarded-for",
      "request.ip",
      "user agent",
    ]);
    expect(piiReads("// cookies() only in a comment\nconst x = 1;")).toEqual(
      [],
    );
  });
});

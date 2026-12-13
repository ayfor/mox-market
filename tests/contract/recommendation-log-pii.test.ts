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
  // S5.2 T13: the session module takes the cookie store as a parameter.
  "src/lib/session/anonymous-session.ts",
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
        // S5.2 T13.
        "src/lib/recommendation-log/disagree.ts",
        "src/lib/recommendation-log/disagree-bucket.ts",
        "src/lib/recommendation-log/sanitize-reason.ts",
        "src/lib/session/anonymous-session.ts",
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

// S5.2 T13 (no PII; S5.2d6, Deviation 6): the disagree route is the one
// cookie reader. It reads the session cookie through request.cookies and
// only the headers its CSRF, content-type and size checks need.
describe("the disagree route reads only the session cookie and its check headers (T13)", () => {
  const ROUTE = "src/app/api/recommendation-log/disagree/route.ts";
  const strip = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const code = strip(readFileSync(path.join(ROOT, ROUTE), "utf8"));

  test("it reads cookies only via request.cookies.get, headers only by these names, and no IP, user agent or forwarded-for", () => {
    expect(code).not.toMatch(/from\s+["']next\/headers["']/);
    expect(code).not.toMatch(/\bcookies\s*\(/);
    expect(code).not.toMatch(/\bheaders\s*\(/);
    expect(code.match(/request\.cookies\.get\(/g)).toHaveLength(1);
    const read = [...code.matchAll(/headers\.get\(\s*"([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(new Set(read)).toEqual(
      new Set([
        "sec-fetch-site",
        "origin",
        "x-forwarded-host",
        "host",
        "content-type",
        "content-length",
      ]),
    );
    expect(code).not.toMatch(/x-forwarded-for|x-real-ip/i);
    expect(code).not.toMatch(/\.ip\b/);
    expect(code).not.toMatch(/user-agent|userAgent/i);
  });

  // S2.9 (S2.9d13): the one cookies() caller is the currency preference
  // reader, which reads only mm_currency, never mm_session; the log path
  // above still reads no cookie.
  test("the only cookies() caller under src/ is the currency preference reader, and the session's only cookie name is mm_session", () => {
    const files = (function walk(dir: string): string[] {
      return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
        (e) => {
          const rel = `${dir}/${e.name}`;
          if (e.isDirectory()) return e.name === "generated" ? [] : walk(rel);
          return /\.tsx?$/.test(e.name) && !isTest(e.name) ? [rel] : [];
        },
      );
    })("src");
    const callers = files.filter((f) =>
      /\bcookies\s*\(/.test(strip(readFileSync(path.join(ROOT, f), "utf8"))),
    );
    expect(callers).toEqual(["src/app/currency-rate.ts"]);
    const currency = strip(
      readFileSync(path.join(ROOT, "src/app/currency-rate.ts"), "utf8"),
    );
    const currencyNamed = [
      ...currency.matchAll(/\.(?:get|set)\(\s*([^,)]+)/g),
    ].map((m) => m[1].trim());
    expect(new Set(currencyNamed)).toEqual(new Set(["CURRENCY_COOKIE"]));
    expect(currency).not.toMatch(/mm_session|SESSION_COOKIE/);
    const session = strip(
      readFileSync(
        path.join(ROOT, "src/lib/session/anonymous-session.ts"),
        "utf8",
      ),
    );
    expect(session).toMatch(/SESSION_COOKIE = "mm_session"/);
    const named = [...session.matchAll(/\.(?:get|set)\(\s*([^,)]+)/g)].map(
      (m) => m[1].trim(),
    );
    expect(named.length).toBeGreaterThan(0);
    expect(new Set(named)).toEqual(new Set(["SESSION_COOKIE"]));
  });
});

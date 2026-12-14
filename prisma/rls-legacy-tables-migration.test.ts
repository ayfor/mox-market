// S0.4 T1 (AC-1; S0.4d1, S0.4d2): 0004_rls_legacy_tables checked as text.
// Its statements are exactly, in order, BEGIN, SET LOCAL lock_timeout = '10s'
// (S0.4d2 as revised by Critique MIG-1), row level security on V1's two
// tables and on _prisma_migrations (IF EXISTS), and COMMIT; no policy, no
// FORCE, nothing destructive. schema.prisma is unchanged in substance,
// because Prisma cannot express row level security (S0.4d9). The checker is
// exercised against planted statements so a weakened rule is noticed.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const sql = readFileSync(
  path.resolve(
    __dirname,
    "migrations",
    "0004_rls_legacy_tables",
    "migration.sql",
  ),
  "utf8",
);
const schema = readFileSync(path.join(__dirname, "schema.prisma"), "utf8");

const EXPECTED = [
  "BEGIN",
  "SET LOCAL lock_timeout = '10s'",
  `ALTER TABLE "tracked_cards" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "price_snapshots" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY`,
  "COMMIT",
];

/** Statements with `--` comments stripped, whitespace collapsed, empty ones dropped. */
function statements(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n")
    .split(";")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s !== "");
}

/** Everything that makes the migration more than the three switches. */
function migrationFindings(text: string): string[] {
  const findings: string[] = [];
  for (const word of [
    "DROP",
    "RENAME",
    "INSERT",
    "UPDATE",
    "DELETE",
    "TRUNCATE",
    "CREATE",
  ]) {
    if (new RegExp(`\\b${word}\\b`, "i").test(text)) findings.push(word);
  }
  if (/\bALTER\s+COLUMN\b/i.test(text)) findings.push("ALTER COLUMN");
  const body = statements(text).join(";\n");
  for (const word of ["FORCE", "POLICY", "DISABLE", "GRANT", "REVOKE"]) {
    if (new RegExp(`\\b${word}\\b`, "i").test(body)) findings.push(word);
  }
  if (JSON.stringify(statements(text)) !== JSON.stringify(EXPECTED)) {
    findings.push("statements: not exactly the six, in order");
  }
  return findings;
}

describe("0004_rls_legacy_tables (T1, AC-1)", () => {
  test("the statements are exactly BEGIN, SET LOCAL lock_timeout, the three ENABLE ROW LEVEL SECURITY, COMMIT, in order", () => {
    expect(statements(sql)).toEqual(EXPECTED);
  });

  test("changes nothing else: no destructive word, no policy, no FORCE, no grant", () => {
    expect(migrationFindings(sql)).toEqual([]);
  });

  test("a comment cites S0.1d24 (row level security with no policy)", () => {
    const comments = sql
      .split("\n")
      .filter((line) => line.trimStart().startsWith("--"))
      .join("\n");
    expect(comments).toContain("S0.1d24");
  });

  test("is pure SQL ending COMMIT;, with no CLI banner", () => {
    expect(sql).not.toMatch(
      /Loaded Prisma config|prisma\.config\.ts|Update available|Prisma schema loaded/,
    );
    expect(sql.trimEnd().endsWith("COMMIT;")).toBe(true);
  });

  test("schema.prisma is unchanged in substance: the seven models and no row level security text", () => {
    const models = [...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]);
    expect(models.sort()).toEqual(
      [
        "TrackedCard",
        "PriceSnapshot",
        "PriceHistory",
        "MtgjsonIdentifier",
        "PriceSyncRun",
        "RecommendationLog",
        "ReferenceRate",
      ].sort(),
    );
    // Comments may mention it (0002's and 0003's notes do); declarations cannot.
    const declarations = schema
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n");
    expect(declarations).not.toMatch(/row.level.security|\bRLS\b|policy/i);
  });
});

describe("the T1 checker notices what it must (negative cases)", () => {
  const planted = (extra: string) =>
    sql.replace(/\nCOMMIT;\n?$/, `\n${extra}\nCOMMIT;\n`);

  test.each([
    ['DROP TABLE "tracked_cards";', "DROP"],
    ['ALTER TABLE "tracked_cards" RENAME TO "x";', "RENAME"],
    [`INSERT INTO "tracked_cards" ("id") VALUES ('x');`, "INSERT"],
    ['UPDATE "tracked_cards" SET "name" = \'x\';', "UPDATE"],
    ['DELETE FROM "tracked_cards";', "DELETE"],
    ['TRUNCATE "price_snapshots";', "TRUNCATE"],
    ['CREATE POLICY "p" ON "tracked_cards" USING (true);', "CREATE"],
    ['CREATE POLICY "p" ON "tracked_cards" USING (true);', "POLICY"],
    [
      'ALTER TABLE "tracked_cards" ALTER COLUMN "name" DROP NOT NULL;',
      "ALTER COLUMN",
    ],
    ['ALTER TABLE "tracked_cards" FORCE ROW LEVEL SECURITY;', "FORCE"],
    ['ALTER TABLE "price_snapshots" DISABLE ROW LEVEL SECURITY;', "DISABLE"],
    ['GRANT SELECT ON "tracked_cards" TO PUBLIC;', "GRANT"],
    ['REVOKE ALL ON "tracked_cards" FROM PUBLIC;', "REVOKE"],
    [
      'ALTER TABLE "price_history" ENABLE ROW LEVEL SECURITY;',
      "statements: not exactly the six, in order",
    ],
  ])("%j → %s", (extra, finding) => {
    const text = planted(extra);
    expect(text).not.toBe(sql);
    expect(migrationFindings(text)).toContain(finding);
  });

  test.each([
    ["dropped", ""],
    ["unbounded", "SET LOCAL lock_timeout = '0'"],
    ["session-wide", "SET lock_timeout = '10s'"],
  ])(
    "a %s lock timeout is reported (Critique MIG-1)",
    (_label, replacement) => {
      const text = sql.replace("SET LOCAL lock_timeout = '10s';", replacement);
      expect(text).not.toBe(sql);
      expect(migrationFindings(text)).toContain(
        "statements: not exactly the six, in order",
      );
    },
  );

  test("FORCE ROW LEVEL SECURITY in place of ENABLE is reported", () => {
    const text = sql.replace(
      'ALTER TABLE "tracked_cards" ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE "tracked_cards" FORCE ROW LEVEL SECURITY',
    );
    expect(text).not.toBe(sql);
    expect(migrationFindings(text)).toEqual(
      expect.arrayContaining([
        "FORCE",
        "statements: not exactly the six, in order",
      ]),
    );
  });
});

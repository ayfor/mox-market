// S2.9 T13 (Migration; S2.9d6): 0003_reference_rates checked as text. Its
// statements are exactly, in order, BEGIN, the CREATE TABLE, the CHECK on
// the rate, row level security and COMMIT; the raw file, comments included,
// carries nothing destructive and names no earlier table. The checker is
// exercised against planted statements so a weakened rule is noticed.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const sql = readFileSync(
  path.resolve(
    __dirname,
    "migrations",
    "0003_reference_rates",
    "migration.sql",
  ),
  "utf8",
);
const schema = readFileSync(path.join(__dirname, "schema.prisma"), "utf8");

const BEGIN = "BEGIN";
const COMMIT = "COMMIT";
const CREATE_TABLE = `CREATE TABLE "reference_rates"`;
const CHECK = `ALTER TABLE "reference_rates" ADD CONSTRAINT "reference_rates_rate_e4_check" CHECK ("rate_e4" BETWEEN 5000 AND 30000)`;
const RLS = `ALTER TABLE "reference_rates" ENABLE ROW LEVEL SECURITY`;
const EXPECTED = [BEGIN, CREATE_TABLE, CHECK, RLS, COMMIT];
const EARLIER_TABLES =
  /tracked_cards|price_snapshots|price_history|mtgjson_identifiers|price_sync_runs|recommendation_log/i;

/** Statements with `--` comments stripped, whitespace-trimmed, empty ones dropped. */
function statements(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/** A statement as its allowlist entry: CREATE TABLE by its head, the rest verbatim. */
function shapeOf(statement: string): string {
  const flat = statement.replace(/\s+/g, " ");
  if (flat.startsWith(`${CREATE_TABLE} (`)) return CREATE_TABLE;
  return flat;
}

/** Everything that makes the migration non-additive, off-list or out of order. */
function migrationFindings(text: string): string[] {
  const findings: string[] = [];
  if (/\bDROP\b/i.test(text)) findings.push("DROP");
  if (/\bRENAME\b/i.test(text)) findings.push("RENAME");
  if (/\bALTER\s+COLUMN\b[\s\S]*?\bTYPE\b/i.test(text))
    findings.push("ALTER COLUMN … TYPE");
  if (/\bUPDATE\b/i.test(text)) findings.push("UPDATE");
  if (/\bINSERT\b/i.test(text)) findings.push("INSERT");
  if (/\bDELETE\b/i.test(text)) findings.push("DELETE");
  if (/\bTRUNCATE\b/i.test(text)) findings.push("TRUNCATE");
  if (EARLIER_TABLES.test(text)) findings.push("names an earlier table");
  const shapes = statements(text).map(shapeOf);
  if (JSON.stringify(shapes) !== JSON.stringify(EXPECTED)) {
    findings.push("statements: not exactly the five, in order");
  }
  return findings;
}

describe("0003_reference_rates (T13)", () => {
  test("the statements are exactly BEGIN, CREATE TABLE, the CHECK, RLS, COMMIT, in order", () => {
    expect(statements(sql).map(shapeOf)).toEqual(EXPECTED);
  });

  test("is purely additive and names no earlier table", () => {
    expect(migrationFindings(sql)).toEqual([]);
  });

  test("the table's columns, its (series, date) primary key, no foreign key", () => {
    const body = statements(sql).find((s) => s.startsWith(CREATE_TABLE))!;
    const columns = [...body.matchAll(/^\s*"(\w+)" ([A-Z][A-Z0-9()]*)/gm)].map(
      (m) => `${m[1]} ${m[2]}`,
    );
    expect(columns).toEqual([
      "series TEXT",
      "date DATE",
      "rate_e4 INTEGER",
      "source TEXT",
      "fetched_at TIMESTAMPTZ(3)",
    ]);
    expect(body).toContain(
      'CONSTRAINT "reference_rates_pkey" PRIMARY KEY ("series","date")',
    );
    expect(sql).not.toMatch(/FOREIGN KEY|REFERENCES/i);
  });

  test("is pure SQL: no CLI banner", () => {
    expect(sql).not.toMatch(
      /Loaded Prisma config|prisma\.config\.ts|Update available|Prisma schema loaded/,
    );
    expect(sql.trimEnd().endsWith("COMMIT;")).toBe(true);
  });

  test("the schema's ReferenceRate maps to reference_rates with a composite id", () => {
    const body = schema.match(/^model ReferenceRate \{([\s\S]*?)^\}/m)?.[1];
    expect(body).toBeDefined();
    expect(body).toMatch(/@@id\(\[series, date\]\)/);
    expect(body).toMatch(/@@map\("reference_rates"\)/);
    expect(body).toMatch(/@map\("rate_e4"\)/);
    expect(body).toMatch(/@db\.Date/);
  });
});

describe("the T13 checker notices what it must (negative cases)", () => {
  const planted = (extra: string) =>
    sql.replace(/\nCOMMIT;\n?$/, `\n${extra}\nCOMMIT;\n`);

  test.each([
    ["DROP TABLE x;", "DROP"],
    [
      'ALTER TABLE "reference_rates" ALTER COLUMN rate_e4 TYPE bigint;',
      "ALTER COLUMN … TYPE",
    ],
    [
      `INSERT INTO "reference_rates" ("series","date","rate_e4","source") VALUES ('FXUSDCAD','2026-12-11',14371,'x');`,
      "INSERT",
    ],
    ['UPDATE "reference_rates" SET "rate_e4" = 1;', "UPDATE"],
    ['DELETE FROM "reference_rates";', "DELETE"],
    ['CREATE INDEX "x" ON "price_history"("date");', "names an earlier table"],
    ['CREATE TABLE "other" ("a" INT);', "statements"],
  ])("%j → %s", (extra, finding) => {
    const text = planted(extra);
    expect(text).not.toBe(sql);
    expect(migrationFindings(text).some((f) => f.startsWith(finding))).toBe(
      true,
    );
  });
});

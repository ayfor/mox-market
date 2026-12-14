// S5.1 T1 (AC-1; S5.1d3, Deviation 1): 0002_recommendation_log checked as
// text. Its statements are exactly, in order, BEGIN, F5's CREATE TABLE, the
// two generated indexes, row level security and COMMIT; the raw file,
// comments included, carries nothing destructive and names no earlier table.
// The checker is exercised against planted statements so a weakened rule is
// noticed. T3's schema half (AC-4): the model's database columns are F5's 17
// and none names a person, address, session or agent.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const MIGRATIONS = path.resolve(__dirname, "migrations");
const sql = readFileSync(
  path.join(MIGRATIONS, "0002_recommendation_log", "migration.sql"),
  "utf8",
);
const schema = readFileSync(path.join(__dirname, "schema.prisma"), "utf8");

const BEGIN = "BEGIN";
const COMMIT = "COMMIT";
const CREATE_TABLE = `CREATE TABLE "recommendation_log"`;
const CREATED_AT_INDEX = `CREATE INDEX "recommendation_log_created_at_idx" ON "recommendation_log"("created_at")`;
const KIND_INDEX = `CREATE INDEX "recommendation_log_kind_params_version_idx" ON "recommendation_log"("kind", "params_version")`;
const RLS = `ALTER TABLE "recommendation_log" ENABLE ROW LEVEL SECURITY`;
const EARLIER_TABLES =
  /tracked_cards|price_snapshots|price_history|mtgjson_identifiers|price_sync_runs/i;

/** F5 §Fields: the table's 17 database columns, in schema order. */
const COLUMNS = [
  "id",
  "created_at",
  "card_id",
  "set_code",
  "finish",
  "applied_finish",
  "asking_price_cents",
  "market_price_cents",
  "kind",
  "confidence",
  "params_version",
  "category",
  "raw_kind",
  "adjusted_kind",
  "disagreed",
  "disagreed_at",
  "disagree_reason",
];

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
  // Raw text, comments included, across line breaks (AC-1).
  if (/\bDROP\b/i.test(text)) findings.push("DROP");
  if (/\bRENAME\b/i.test(text)) findings.push("RENAME");
  if (/\bALTER\s+COLUMN\b[\s\S]*?\bTYPE\b/i.test(text))
    findings.push("ALTER COLUMN … TYPE");
  if (/\bALTER\s+TABLE\b[^;]*?\bDROP\b/i.test(text))
    findings.push("ALTER TABLE … DROP");
  if (/\bUPDATE\b/i.test(text)) findings.push("UPDATE");
  if (/\bINSERT\b/i.test(text)) findings.push("INSERT");
  if (/\bDELETE\b/i.test(text)) findings.push("DELETE");
  if (EARLIER_TABLES.test(text)) findings.push("names an earlier table");
  const shapes = statements(text).map(shapeOf);
  const expected = [
    BEGIN,
    CREATE_TABLE,
    CREATED_AT_INDEX,
    KIND_INDEX,
    RLS,
    COMMIT,
  ];
  if (JSON.stringify(shapes) !== JSON.stringify(expected)) {
    findings.push("statements: not exactly F5's six, in order");
  }
  return findings;
}

/** The RecommendationLog model's database column names, from the schema text. */
function modelColumns(text: string): string[] {
  const body = text.match(/^model RecommendationLog \{([\s\S]*?)^\}/m)?.[1];
  if (body === undefined) throw new Error("no RecommendationLog model");
  return body
    .split("\n")
    .map((raw) => raw.replace(/\/\/.*$/, "").trim())
    .filter((line) => line !== "" && !line.startsWith("@@"))
    .map(
      (line) => line.match(/@map\("([^"]+)"\)/)?.[1] ?? line.split(/\s+/)[0],
    );
}

describe("0002_recommendation_log (T1, AC-1)", () => {
  test("the statements are exactly BEGIN, CREATE TABLE, the two indexes, RLS, COMMIT, in order", () => {
    expect(statements(sql).map(shapeOf)).toEqual([
      BEGIN,
      CREATE_TABLE,
      CREATED_AT_INDEX,
      KIND_INDEX,
      RLS,
      COMMIT,
    ]);
  });

  test("is purely additive and names no earlier table", () => {
    expect(migrationFindings(sql)).toEqual([]);
  });

  test("the table has F5's 17 columns, its primary key on id and no foreign key", () => {
    const body = statements(sql).find((s) => s.startsWith(CREATE_TABLE))!;
    const columns = [...body.matchAll(/^\s*"(\w+)" [A-Z]/gm)].map((m) => m[1]);
    expect(columns).toEqual(COLUMNS);
    expect(body).toContain(
      'CONSTRAINT "recommendation_log_pkey" PRIMARY KEY ("id")',
    );
    expect(sql).not.toMatch(/FOREIGN KEY|REFERENCES/i);
  });

  test("is pure SQL: no CLI banner", () => {
    expect(sql).not.toMatch(
      /Loaded Prisma config|prisma\.config\.ts|Update available|Prisma schema loaded/,
    );
    expect(sql.trimEnd().endsWith("COMMIT;")).toBe(true);
  });

  // S0.4 (T8): 0004_rls_legacy_tables follows S2.9's 0003.
  test("migration directories are exactly 0000_baseline, 0001_price_history, 0002_recommendation_log, 0003_reference_rates, 0004_rls_legacy_tables", () => {
    const dirs = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(dirs).toEqual([
      "0000_baseline",
      "0001_price_history",
      "0002_recommendation_log",
      "0003_reference_rates",
      "0004_rls_legacy_tables",
    ]);
  });
});

describe("the T1 checker notices what it must (negative cases)", () => {
  const planted = (extra: string) =>
    sql.replace(/\nCOMMIT;\n?$/, `\n${extra}\nCOMMIT;\n`);

  test.each([
    ["DROP TABLE x;", "DROP"],
    [
      'ALTER TABLE "recommendation_log" ALTER COLUMN kind TYPE int;',
      "ALTER COLUMN … TYPE",
    ],
    [`INSERT INTO "recommendation_log" ("id") VALUES ('x');`, "INSERT"],
    ['UPDATE "recommendation_log" SET "kind" = \'buy\';', "UPDATE"],
    ['DELETE FROM "recommendation_log";', "DELETE"],
    ['ALTER TABLE "recommendation_log" RENAME TO x;', "RENAME"],
    ['CREATE INDEX "x" ON "price_history"("date");', "names an earlier table"],
    ['CREATE TABLE "other" ("a" INT);', "statements"],
  ])("%j → %s", (extra, finding) => {
    const text = planted(extra);
    expect(text).not.toBe(sql);
    const found = migrationFindings(text);
    expect(found.some((f) => f.startsWith(finding))).toBe(true);
  });
});

describe("no PII in the model (T3, AC-4)", () => {
  test("the RecommendationLog model's database columns are exactly F5's 17", () => {
    expect(modelColumns(schema)).toEqual(COLUMNS);
  });

  test("no column names a user, IP, address, session, cookie, agent or email", () => {
    const pii = /user|ip|addr|session|cookie|agent|email|ua_/i;
    expect(modelColumns(schema).filter((c) => pii.test(c))).toEqual([]);
    // Self-test: the pattern catches what it must.
    expect(
      ["user_id", "ip", "remote_addr", "session_id", "ua_string"].every((c) =>
        pii.test(c),
      ),
    ).toBe(true);
  });
});

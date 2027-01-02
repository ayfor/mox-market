// S5.1's integration support (S0.1d10's harness): scratch databases migrated
// with every migration or only some, and a logPrisma-shaped client on
// one. Every URL is checked local before any socket or Prisma command.
import { PrismaClient } from "@/generated/prisma/client";
import { LOG_POOL_LIMITS, runtimePoolConfig } from "@/lib/prisma-pool";
import { PrismaPg } from "@prisma/adapter-pg";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { assertLocalDatabaseUrl, withClient } from "./local-db";
import {
  createScratchDatabase,
  dropScratchDatabase,
  prismaCli,
  ROOT,
  type ScratchDatabase,
} from "./scratch-db";

export const ALL_MIGRATIONS = [
  "0000_baseline",
  "0001_price_history",
  "0002_recommendation_log",
  "0003_reference_rates",
  // S0.4 (T8): row level security on V1's tables and _prisma_migrations.
  "0004_rls_legacy_tables",
] as const;

/** V1's two tables, which 0004_rls_legacy_tables turned row level security on for. */
export const V1_TABLES = ["price_snapshots", "tracked_cards"] as const;

/**
 * S0.4 T8 (S0.4d5): an earlier-table catalog as 0004 leaves it. Exactly
 * `relrowsecurity: true` on V1's two `options` rows, nothing else, so a
 * comparison against a database built before 0004 still fails on any other
 * change. Throws when either V1 row is missing or already on.
 */
export function withV1RowSecurity<
  T extends { options: { relname: string; relrowsecurity: boolean }[] },
>(before: T): T {
  const flipped = before.options.filter((row) =>
    (V1_TABLES as readonly string[]).includes(row.relname),
  );
  if (
    flipped.length !== V1_TABLES.length ||
    flipped.some((row) => row.relrowsecurity)
  ) {
    throw new Error(
      "withV1RowSecurity: expected V1's two tables with row level security off",
    );
  }
  return {
    ...before,
    options: before.options.map((row) =>
      (V1_TABLES as readonly string[]).includes(row.relname)
        ? { ...row, relrowsecurity: true }
        : row,
    ),
  };
}

/**
 * A scratch database with `keep` migrations deployed (every migration by default),
 * through a config whose migrations path holds only those.
 */
export async function migratedScratch(
  serverUrl: string,
  prefix: string,
  keep: readonly string[] = ALL_MIGRATIONS,
): Promise<ScratchDatabase> {
  const db = await createScratchDatabase(serverUrl, prefix);
  const dir = mkdtempSync(path.join(tmpdir(), "mox-s51-db-"));
  try {
    for (const name of keep) {
      cpSync(
        path.join(ROOT, "prisma", "migrations", name),
        path.join(dir, "migrations", name),
        { recursive: true },
      );
    }
    cpSync(
      path.join(ROOT, "prisma", "migrations", "migration_lock.toml"),
      path.join(dir, "migrations", "migration_lock.toml"),
    );
    const config = path.join(dir, "prisma.config.mjs");
    writeFileSync(
      config,
      `export default {
  schema: ${JSON.stringify(path.join(ROOT, "prisma", "schema.prisma"))},
  migrations: { path: ${JSON.stringify(path.join(dir, "migrations"))} },
  datasource: { url: process.env.POSTGRES_URL_NON_POOLING },
};
`,
    );
    const deployed = prismaCli(
      ["migrate", "deploy", "--config", config],
      db.url,
    );
    if (deployed.status !== 0) {
      await dropScratchDatabase(serverUrl, db.name);
      throw new Error(`migrate deploy failed:\n${deployed.output}`);
    }
    return db;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A client shaped like logPrisma (LOG_POOL_LIMITS) on a local URL. */
export function logClientFor(url: string): PrismaClient {
  assertLocalDatabaseUrl(url);
  return new PrismaClient({
    adapter: new PrismaPg(runtimePoolConfig(url, { limits: LOG_POOL_LIMITS })),
  });
}

/**
 * The client as a getter: fits LogWriteClientGetter and DisagreeClientGetter
 * structurally, with no cast (S0.7d3).
 */
export const asLogClient =
  (client: PrismaClient) => async (): Promise<PrismaClient> =>
    client;

/** count(*) of recommendation_log. */
export function logRowCount(url: string): Promise<number> {
  return withClient(url, async (c) => {
    const { rows } = await c.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM recommendation_log",
    );
    return rows[0].n;
  });
}

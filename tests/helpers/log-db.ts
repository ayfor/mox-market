// S5.1's integration support (S0.1d10's harness): scratch databases migrated
// with every migration or only some, and a logPrisma-shaped client on
// one. Every URL is checked local before any socket or Prisma command.
import { PrismaClient } from "@/generated/prisma/client";
import { LOG_POOL_LIMITS, runtimePoolConfig } from "@/lib/prisma-pool";
import type { LogWriteClient } from "@/lib/recommendation-log/write";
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
] as const;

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

/** The client as the writer's getter type. */
export const asLogClient = (client: PrismaClient) => async () =>
  client as unknown as LogWriteClient;

/** count(*) of recommendation_log. */
export function logRowCount(url: string): Promise<number> {
  return withClient(url, async (c) => {
    const { rows } = await c.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM recommendation_log",
    );
    return rows[0].n;
  });
}

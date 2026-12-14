// S0.4's integration support (S0.4d3): scratch databases owned by a login
// role that is neither a superuser nor BYPASSRLS, so an owner-side proof
// about row level security proves something (the local postgres superuser
// bypasses RLS even under FORCE). Every URL is checked local before any
// socket or Prisma command. Roles are cluster-wide, so names carry the PID
// and a counter, and drop() removes the database first, then the role.
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { assertLocalDatabaseUrl, withClient, withDatabase } from "./local-db";
import { ALL_MIGRATIONS } from "./log-db";
import {
  createScratchDatabase,
  dropScratchDatabase,
  prismaCli,
  ROOT,
} from "./scratch-db";

/** Fails a lock wait or a runaway statement fast instead of hanging (S0.4 AC-2). */
export const TIMEOUT_OPTIONS =
  "-c lock_timeout=5000 -c statement_timeout=30000";

const OWNER_PASSWORD = "owner";
const ROLE_NAME = /^mox_s04_[a-z]+_\d+_\d+$/;
let counter = 0;

/** A unique, identifier-safe role name for this process. */
export function roleName(kind: "owner" | "anon"): string {
  counter += 1;
  return `mox_s04_${kind}_${process.pid}_${counter}`;
}

/** `url` with another user, password and the timeout options. */
export function asRole(url: string, role: string, password: string): string {
  const parsed = assertLocalDatabaseUrl(url);
  parsed.username = role;
  parsed.password = password;
  parsed.searchParams.set("options", TIMEOUT_OPTIONS);
  return parsed.toString();
}

/** DROP ROLE for a role this helper made, after its objects are gone. */
export async function dropRole(serverUrl: string, role: string) {
  if (!ROLE_NAME.test(role)) throw new Error("bad scratch role name");
  await withClient(serverUrl, (c) => c.query(`DROP ROLE IF EXISTS "${role}"`));
}

/**
 * A copy of prisma/migrations holding only `keep` (with `edit` applied), and
 * a config pointing at it with the real schema. The caller removes `dir`.
 */
export function migrationsCopy(
  keep: readonly string[],
  edit?: (dir: string) => void,
): { dir: string; config: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "mox-s04-mig-"));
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
  edit?.(dir);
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
  return { dir, config };
}

export interface OwnerScratch {
  /** The owner role's URL, with TIMEOUT_OPTIONS. */
  readonly url: string;
  /** The server's own (superuser) URL for this database. */
  readonly adminUrl: string;
  readonly name: string;
  readonly role: string;
  drop(): Promise<void>;
}

/**
 * Creates a login role (NOSUPERUSER NOBYPASSRLS NOCREATEROLE, CREATEDB so
 * `migrate dev` can make its shadow database) and a database it owns, then,
 * unless `keep` is empty, deploys `keep` (default every migration) as that
 * role through a config holding only those migrations.
 */
export async function ownerScratch(
  serverUrl: string,
  prefix: string,
  keep: readonly string[] = ALL_MIGRATIONS,
): Promise<OwnerScratch> {
  assertLocalDatabaseUrl(serverUrl);
  const role = roleName("owner");
  await withClient(serverUrl, (c) =>
    c.query(
      `CREATE ROLE "${role}" LOGIN PASSWORD '${OWNER_PASSWORD}' NOSUPERUSER NOBYPASSRLS CREATEDB NOCREATEROLE`,
    ),
  );
  let name: string | undefined;
  const drop = async () => {
    if (name !== undefined) await dropScratchDatabase(serverUrl, name);
    await dropRole(serverUrl, role);
  };
  try {
    const db = await createScratchDatabase(serverUrl, prefix);
    name = db.name;
    await withClient(serverUrl, (c) =>
      c.query(`ALTER DATABASE "${db.name}" OWNER TO "${role}"`),
    );
    const url = asRole(db.url, role, OWNER_PASSWORD);
    if (keep.length > 0) {
      const copy = migrationsCopy(keep);
      try {
        const deployed = prismaCli(
          ["migrate", "deploy", "--config", copy.config],
          url,
        );
        if (deployed.status !== 0) {
          throw new Error(`migrate deploy failed:\n${deployed.output}`);
        }
      } finally {
        rmSync(copy.dir, { recursive: true, force: true });
      }
    }
    return {
      url,
      adminUrl: withDatabase(serverUrl, db.name),
      name: db.name,
      role,
      drop,
    };
  } catch (error) {
    await drop().catch(() => undefined);
    throw error;
  }
}

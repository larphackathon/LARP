/**
 * Opens the Sachet database. With DATABASE_URL set (Supabase or any Postgres) it uses postgres-js;
 * without it, PGlite (embedded Postgres) in app/.data/pglite, or in memory when
 * SACHET_PGLITE_DIR=memory:// (tests, read-only hosts).
 *
 * Relative imports with .ts extensions only, so app/scripts can run this file with plain Node.
 */
import { join } from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema.ts";

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;
export interface DbHandle {
  db: Db;
  driver: "pglite" | "postgres";
  /** Where PGlite keeps its files, or "memory" */
  location: string;
  close: () => Promise<void>;
}

export const MIGRATIONS_DIR = join(process.cwd(), "src", "server", "db", "migrations");

export function pgliteDir(env: NodeJS.ProcessEnv = process.env): string {
  const dir = env.SACHET_PGLITE_DIR?.trim();
  if (dir) return dir;
  // Serverless hosts have a read-only file system: keep the demo database in memory there.
  if (env.VERCEL) return "memory://";
  return join(process.cwd(), ".data", "pglite");
}

export async function openDatabase(env: NodeJS.ProcessEnv = process.env): Promise<DbHandle> {
  const url = env.DATABASE_URL?.trim();
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    // prepare: false keeps it compatible with Supabase's transaction pooler (port 6543)
    const client = postgres(url, { max: 5, prepare: false, idle_timeout: 20, connect_timeout: 10 });
    return { db: drizzle(client, { schema }) as unknown as Db, driver: "postgres", location: "DATABASE_URL", close: () => client.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = pgliteDir(env);
  if (!dir.startsWith("memory://")) {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(dir, { recursive: true });
  }
  const client = new PGlite(dir);
  await client.waitReady;
  return {
    db: drizzle(client, { schema }) as unknown as Db,
    driver: "pglite",
    location: dir.startsWith("memory://") ? "memory" : dir,
    close: () => client.close(),
  };
}

/** Applies every pending migration in src/server/db/migrations. Safe to repeat. */
export async function migrateDatabase(handle: DbHandle): Promise<void> {
  if (handle.driver === "postgres") {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(handle.db as any, { migrationsFolder: MIGRATIONS_DIR });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(handle.db as any, { migrationsFolder: MIGRATIONS_DIR });
  }
}

import "server-only";
import { sql } from "drizzle-orm";
import { migrateDatabase, openDatabase, type Db, type DbHandle } from "./connect";
import { isSeeded, seedDatabase } from "./seed";

/**
 * The server's one database handle. PGlite (no DATABASE_URL) is migrated and, when empty, seeded on
 * first use, so `npm run dev` works on a fresh clone. A Postgres DATABASE_URL is never changed
 * automatically: run `npm run db:migrate` and `npm run db:seed` against it on purpose.
 */
const g = globalThis as unknown as { __sachetDb?: Promise<DbHandle> };

async function init(): Promise<DbHandle> {
  const handle = await openDatabase();
  if (handle.driver === "pglite") {
    await migrateDatabase(handle);
    if (!(await isSeeded(handle.db))) await seedDatabase(handle.db);
  }
  return handle;
}

export function getDbHandle(): Promise<DbHandle> {
  if (!g.__sachetDb) {
    g.__sachetDb = init().catch((e) => {
      g.__sachetDb = undefined;
      throw e;
    });
  }
  return g.__sachetDb;
}

export async function getDb(): Promise<Db> {
  return (await getDbHandle()).db;
}

/** Tests only: close and forget the handle so the next call opens a fresh database. */
export async function resetDb(): Promise<void> {
  const p = g.__sachetDb;
  g.__sachetDb = undefined;
  if (p) await (await p.catch(() => null))?.close();
}

export interface DatabaseHealth {
  status: "ok" | "unavailable";
  driver: "pglite" | "postgres" | null;
  latencyMs: number | null;
  /** Safe to show: no connection string, host or error body */
  message: string;
}

export async function databaseHealth(): Promise<DatabaseHealth> {
  const started = Date.now();
  try {
    const handle = await getDbHandle();
    await handle.db.execute(sql`select 1`);
    return {
      status: "ok",
      driver: handle.driver,
      latencyMs: Date.now() - started,
      message: handle.driver === "pglite" ? `Embedded PGlite (${handle.location === "memory" ? "in memory" : "local file"})` : "Postgres via DATABASE_URL",
    };
  } catch {
    return { status: "unavailable", driver: null, latencyMs: null, message: "The database could not be reached." };
  }
}

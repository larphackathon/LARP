// npm run db:migrate: applies pending migrations. PGlite in app/.data/pglite, or DATABASE_URL if set.
// Never drops or rewrites tables: migrations are additive (STATE.md).
import { migrateDatabase, openDatabase } from "../src/server/db/connect.ts";

const handle = await openDatabase();
try {
  await migrateDatabase(handle);
  console.log(`Migrations applied (${handle.driver}, ${handle.location}).`);
} finally {
  await handle.close();
}

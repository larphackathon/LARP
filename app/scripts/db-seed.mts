// npm run db:seed: loads Nepal areas, data sources and the labelled DEMO records. Insert-only and
// repeatable: existing rows are never changed or deleted.
import { migrateDatabase, openDatabase } from "../src/server/db/connect.ts";
import { seedDatabase } from "../src/server/db/seed.ts";

const handle = await openDatabase();
try {
  await migrateDatabase(handle);
  const { inserted } = await seedDatabase(handle.db);
  const total = Object.values(inserted).reduce((a, b) => a + b, 0);
  console.log(`Seed loaded (${handle.driver}, ${handle.location}): ${total} new rows.`);
  for (const [table, n] of Object.entries(inserted)) console.log(`  ${table}: ${n}`);
} finally {
  await handle.close();
}

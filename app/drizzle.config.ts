import { defineConfig } from "drizzle-kit";

/**
 * Drizzle Kit generates the SQL migrations from src/server/db/schema.ts:
 *   npx drizzle-kit generate --name <change>
 * Migrations are applied by `npm run db:migrate` (PGlite locally, Postgres when DATABASE_URL is set).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./src/server/db/migrations",
});

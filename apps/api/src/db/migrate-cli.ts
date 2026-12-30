import "dotenv/config";
import { createDb } from "./client.js";
import { DEFAULT_MIGRATIONS_DIR, runMigrations } from "./migrator.js";

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }

  const handle = createDb(databaseUrl);
  try {
    await runMigrations(handle.db, DEFAULT_MIGRATIONS_DIR);
    console.log(`[db:migrate] Applied migrations from ${DEFAULT_MIGRATIONS_DIR}`);
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error("[db:migrate] Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});

import { loadEnv } from "../config/env.js";
import { closeDatabaseClient, createDatabaseClient } from "./client.js";
import { runMigrations } from "./migrate.js";

/**
 * Standalone migration CLI runnable in both Windows development (`npm run db:migrate`)
 * and autonomous Termux production (`npm run db:migrate:prod`) without `drizzle-kit`.
 */
async function main(): Promise<void> {
  const env = loadEnv();
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to run database migrations");
  }

  const client = createDatabaseClient({
    connectionString: env.DATABASE_URL,
    max: 1,
    idleTimeoutMillis: env.DB_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: env.DB_CONNECTION_TIMEOUT_MS,
  });

  try {
    await runMigrations(client);
    process.stdout.write("Database migrations applied successfully.\n");
  } finally {
    await closeDatabaseClient(client);
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Migration failed: ${message}\n`);
  process.exit(1);
});

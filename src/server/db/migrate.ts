import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { DatabaseClient } from "./client.js";

/**
 * Applies version-controlled SQL migrations from the `drizzle/` directory using
 * Drizzle's pure-JS runtime migrator (no `drizzle-kit` required in production on Termux).
 */
export async function runMigrations(
  client: DatabaseClient,
  migrationsFolder = path.resolve(process.cwd(), "drizzle")
): Promise<void> {
  await migrate(client.db, { migrationsFolder });
}

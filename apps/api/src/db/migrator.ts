import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { AppDatabase } from "./client.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * Resolves `apps/api/drizzle` consistently whether executed from `src/db` (tsx/Vitest)
 * or compiled `dist/db` (Node production build on Windows or Termux ARM64).
 */
export const DEFAULT_MIGRATIONS_DIR = path.resolve(currentDir, "../../drizzle");

export async function runMigrations(
  db: AppDatabase,
  migrationsFolder: string = DEFAULT_MIGRATIONS_DIR,
): Promise<void> {
  await migrate(db, { migrationsFolder });
}

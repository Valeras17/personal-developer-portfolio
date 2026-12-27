import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { DatabaseClient } from "./client.js";
import * as schema from "./schema.js";

/** Fixed PostgreSQL advisory lock key serializing concurrent migration runs safely. */
const MIGRATION_ADVISORY_LOCK_KEY = 783_412_900;

/**
 * Applies version-controlled SQL migrations from the `drizzle/` directory using
 * Drizzle's pure-JS runtime migrator (no `drizzle-kit` required in production on Termux).
 * Serializes concurrent migration callers via a dedicated session advisory lock.
 */
export async function runMigrations(
  client: DatabaseClient,
  migrationsFolder = path.resolve(process.cwd(), "drizzle")
): Promise<void> {
  const dedicatedConn = await client.pool.connect();
  let lockAcquired = false;
  let releaseError: Error | undefined;

  try {
    await dedicatedConn.query("SELECT pg_advisory_lock($1)", [MIGRATION_ADVISORY_LOCK_KEY]);
    lockAcquired = true;
    const lockedDb = drizzle(dedicatedConn, { schema });
    await migrate(lockedDb, { migrationsFolder });
  } finally {
    if (lockAcquired) {
      try {
        await dedicatedConn.query("SELECT pg_advisory_unlock($1)", [MIGRATION_ADVISORY_LOCK_KEY]);
      } catch (err) {
        // Never mask the original migration error; pass unlock failure to pool.release(err)
        // so pg destroys the connection and PostgreSQL releases the session lock automatically.
        releaseError = err instanceof Error ? err : new Error(String(err));
      }
    }
    dedicatedConn.release(releaseError);
  }
}

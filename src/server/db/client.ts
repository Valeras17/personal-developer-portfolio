import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export type AppDatabase = NodePgDatabase<typeof schema>;

export interface DatabaseClient {
  pool: Pool;
  db: AppDatabase;
}

export interface DatabaseClientOptions {
  connectionString: string;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

/**
 * Creates a reusable PostgreSQL connection pool and typed Drizzle ORM instance.
 * Uses pure-JS `pg` so the production runtime stays free of native Android ARM64 binaries.
 */
export function createDatabaseClient(options: DatabaseClientOptions): DatabaseClient {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.max ?? 10,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
  });

  const db = drizzle(pool, { schema });
  return { pool, db };
}

/**
 * Verifies PostgreSQL connectivity using a lightweight `SELECT 1` probe.
 * Supports optional bounded retries to tolerate PostgreSQL finishing startup
 * shortly after Node.js on autonomous device reboots (ADR 0001).
 */
export async function checkDatabaseConnection(
  client: DatabaseClient,
  options: { retries?: number; retryDelayMs?: number } = {}
): Promise<void> {
  const retries = options.retries ?? 0;
  const retryDelayMs = options.retryDelayMs ?? 500;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await client.pool.query("SELECT 1");
      return;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }

  throw lastError;
}

/**
 * Gracefully drains and closes all pooled PostgreSQL connections.
 */
export async function closeDatabaseClient(client: DatabaseClient): Promise<void> {
  await client.pool.end();
}

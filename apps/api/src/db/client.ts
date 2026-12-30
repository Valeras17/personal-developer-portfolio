import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import { schema } from "./schema.js";

export type AppDatabase = NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  pool: Pool;
  db: AppDatabase;
  close: () => Promise<void>;
}

export function createDbPool(connectionString: string, overrides: PoolConfig = {}): Pool {
  if (!connectionString || !connectionString.trim()) {
    throw new Error("DATABASE_URL is required to initialize the PostgreSQL connection pool.");
  }

  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ...overrides,
  });
}

export function createDb(connectionString: string, overrides: PoolConfig = {}): DatabaseHandle {
  const pool = createDbPool(connectionString, overrides);
  const db = drizzle({ client: pool, schema });

  return {
    pool,
    db,
    close: async () => {
      await pool.end();
    },
  };
}

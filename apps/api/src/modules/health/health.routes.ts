import { sql } from "drizzle-orm";
import { Router } from "express";
import type { HealthResponse } from "@portfolio/shared";
import type { ApiConfig } from "../../config/env.js";
import type { AppDatabase } from "../../db/client.js";
import type { MongoConnectionService } from "../../infra/mongodb.service.js";

const DEFAULT_PG_PROBE_TIMEOUT_MS = 3_000;

export interface HealthRouterDeps {
  db?: AppDatabase;
  pingPostgres?: () => Promise<void>;
  probeTimeoutMs?: number;
}

async function probePostgres(probeFn: () => Promise<void>, timeoutMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probeFn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("PostgreSQL health probe timed out."));
        }, timeoutMs);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export function createHealthRouter(
  config: ApiConfig,
  mongoConnectionService?: MongoConnectionService,
  deps: HealthRouterDeps = {},
): Router {
  const router = Router();
  const timeoutMs = deps.probeTimeoutMs ?? DEFAULT_PG_PROBE_TIMEOUT_MS;

  router.get("/", async (_req, res) => {
    const mongodbAtlas = mongoConnectionService
      ? mongoConnectionService.getHealthDependencyStatus()
      : config.MONGODB_URI
        ? "unavailable"
        : "not_configured";

    let postgres: HealthResponse["dependencies"]["postgres"];
    let status: HealthResponse["status"] = "ok";

    if (deps.pingPostgres || deps.db) {
      const pingFn =
        deps.pingPostgres ??
        (async () => {
          await deps.db!.execute(sql`SELECT 1`);
        });
      const healthy = await probePostgres(pingFn, timeoutMs);
      postgres = healthy ? "connected" : "unavailable";
      status = healthy ? "ok" : "degraded";
    } else {
      postgres = config.DATABASE_URL ? "configured" : "unavailable";
    }

    const payload: HealthResponse = {
      status,
      service: "portfolio-api",
      timestamp: new Date().toISOString(),
      environment: config.NODE_ENV,
      dependencies: {
        postgres,
        mongodbAtlas,
      },
    };
    res.status(200).json(payload);
  });

  return router;
}

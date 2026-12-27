import type { FastifyPluginAsync } from "fastify";
import { checkDatabaseConnection } from "../../db/client.js";

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  database: "connected" | "disabled" | "error";
  timestamp: string;
  uptimeSeconds: number;
}

/**
 * Operational health endpoint verifying that the single-process server (and
 * PostgreSQL pool when enabled) is ready without exposing secrets or internal paths.
 */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Reply: HealthResponse }>("/health", async (request, reply) => {
    let database: HealthResponse["database"] = "disabled";

    if (app.dbClient) {
      try {
        await checkDatabaseConnection(app.dbClient);
        database = "connected";
      } catch (err) {
        request.log.error({ err }, "Database health check failed");
        database = "error";
        return reply.code(503).send({
          status: "degraded",
          service: "personal-developer-portfolio",
          database,
          timestamp: new Date().toISOString(),
          uptimeSeconds: Math.floor(process.uptime()),
        });
      }
    }

    return {
      status: "ok",
      service: "personal-developer-portfolio",
      database,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  });
};

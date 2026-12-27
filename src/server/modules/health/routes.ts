import type { FastifyPluginAsync } from "fastify";

export interface HealthResponse {
  status: "ok";
  service: string;
  timestamp: string;
  uptimeSeconds: number;
}

/**
 * Minimal operational health endpoint for verifying that the single-process
 * server is alive without exposing secrets or internal paths.
 */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Reply: HealthResponse }>("/health", async () => {
    return {
      status: "ok",
      service: "personal-developer-portfolio",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  });
};

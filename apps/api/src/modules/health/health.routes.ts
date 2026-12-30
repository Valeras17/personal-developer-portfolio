import { Router } from "express";
import type { HealthResponse } from "@portfolio/shared";
import type { ApiConfig } from "../../config/env.js";

export function createHealthRouter(config: ApiConfig): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    const payload: HealthResponse = {
      status: "ok",
      service: "portfolio-api",
      timestamp: new Date().toISOString(),
      environment: config.NODE_ENV,
      dependencies: {
        postgres: config.DATABASE_URL ? "configured" : "unavailable",
        mongodbAtlas: config.MONGODB_URI ? "unavailable" : "not_configured",
      },
    };
    res.status(200).json(payload);
  });

  return router;
}

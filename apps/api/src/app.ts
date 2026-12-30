import express, { type Express } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { ApiConfig } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createHealthRouter } from "./modules/health/health.routes.js";

export function createApp(config: ApiConfig): Express {
  const app = express();

  app.disable("x-powered-by");
  if (config.TRUST_PROXY) {
    app.set("trust proxy", 1);
  }

  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));

  if (config.NODE_ENV !== "test") {
    app.use(
      "/api",
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 300,
        standardHeaders: "draft-8",
        legacyHeaders: false,
      }),
    );
  }

  app.use("/api/health", createHealthRouter(config));

  app.use("/api", notFoundHandler);
  app.use(errorHandler);

  return app;
}

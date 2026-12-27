import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyMiddie from "@fastify/middie";
import fastifyStatic from "@fastify/static";
import type { DestinationStream } from "pino";
import type { AppEnv } from "./config/env.js";
import {
  checkDatabaseConnection,
  closeDatabaseClient,
  createDatabaseClient,
  type AppDatabase,
  type DatabaseClient,
} from "./db/client.js";
import { createLoggerOptions } from "./logging/logger.js";
import { healthRoutes } from "./modules/health/routes.js";

declare module "fastify" {
  interface FastifyInstance {
    dbClient: DatabaseClient | null;
    db: AppDatabase | null;
  }
}

type AstroMiddlewareHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next?: (err?: unknown) => void,
  locals?: Record<string, unknown>
) => void | Promise<void>;

export interface BuildAppOptions {
  env: AppEnv;
  /** Directory containing built Astro output (`client/` and `server/entry.mjs`). */
  webDistDir?: string;
  /** Skip mounting compiled Astro middleware (useful for isolated API-only unit tests). */
  enableWeb?: boolean;
  /** Enable PostgreSQL pool initialization (defaults to true when DATABASE_URL is configured). */
  enableDb?: boolean;
  /** Optional externally managed DatabaseClient (primarily for integration tests). */
  dbClient?: DatabaseClient;
  /** Optional raw Pino stream override for deterministic log inspection in tests. */
  logStream?: DestinationStream;
}

/**
 * Constructs the single-process modular monolith Fastify application hosting the
 * PostgreSQL/Drizzle pool, REST API modules (`/api/*`), and Astro 7 SSR middleware.
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const {
    env,
    webDistDir = path.resolve(process.cwd(), "dist", "web"),
    enableWeb = true,
    enableDb = Boolean(options.dbClient || options.env.DATABASE_URL),
    dbClient: externalDbClient,
    logStream,
  } = options;

  const loggerConfig = createLoggerOptions({
    env,
    ...(logStream ? { stream: logStream } : {}),
  });

  const app = Fastify({
    trustProxy: env.TRUST_PROXY,
    logger: loggerConfig,
  });

  // Initialize PostgreSQL connection pool and integrate graceful shutdown via onClose.
  let activeDbClient: DatabaseClient | null = null;
  let ownsDbClient = false;

  if (enableDb) {
    if (externalDbClient) {
      activeDbClient = externalDbClient;
    } else if (env.DATABASE_URL) {
      activeDbClient = createDatabaseClient({
        connectionString: env.DATABASE_URL,
        max: env.DB_POOL_MAX,
        idleTimeoutMillis: env.DB_IDLE_TIMEOUT_MS,
        connectionTimeoutMillis: env.DB_CONNECTION_TIMEOUT_MS,
      });
      ownsDbClient = true;
    } else {
      throw new Error("Database is enabled, but DATABASE_URL is not configured");
    }

    try {
      await checkDatabaseConnection(activeDbClient, {
        retries: env.NODE_ENV === "production" ? 5 : 1,
        retryDelayMs: 500,
      });
    } catch (error) {
      if (ownsDbClient) {
        await closeDatabaseClient(activeDbClient);
      }
      throw error;
    }

    if (ownsDbClient) {
      const ownedClient = activeDbClient;
      app.addHook("onClose", async () => {
        app.log.info("Closing PostgreSQL connection pool");
        await closeDatabaseClient(ownedClient);
      });
    }
  }

  app.decorate("dbClient", activeDbClient);
  app.decorate("db", activeDbClient ? activeDbClient.db : null);

  // Centralized error handling logs full error context locally while returning sanitized responses.
  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, "Unhandled request error");
    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : 500;

    if (request.url.startsWith("/api/") || request.url === "/api") {
      return reply.code(statusCode).send({
        error: statusCode >= 500 ? "Internal Server Error" : (error as Error).message,
      });
    }

    return reply
      .code(statusCode)
      .type("text/plain; charset=utf-8")
      .send(statusCode >= 500 ? "Internal Server Error" : (error as Error).message);
  });

  // Register modular backend API routes under /api.
  await app.register(healthRoutes, { prefix: "/api" });

  // Mount Astro 7 compiled client assets and official @astrojs/node middleware when built output exists.
  if (enableWeb) {
    const clientDir = path.join(webDistDir, "client");
    const serverEntryPath = path.join(webDistDir, "server", "entry.mjs");

    if (fs.existsSync(clientDir) && fs.existsSync(serverEntryPath)) {
      await app.register(fastifyStatic, {
        root: clientDir,
        index: false,
      });

      await app.register(fastifyMiddie);

      const astroModule = (await import(pathToFileURL(serverEntryPath).href)) as {
        handler?: AstroMiddlewareHandler;
      };

      if (typeof astroModule.handler !== "function") {
        throw new Error(
          `Expected Astro middleware export "handler" in ${serverEntryPath}`
        );
      }

      const ssrHandler = astroModule.handler;

      app.use((req, res, next) => {
        const rawUrl = req.url ?? "/";
        const pathname = rawUrl.split("?")[0] ?? "/";

        // Bypass Astro SSR for API routes and prebuilt static assets served by @fastify/static.
        if (
          pathname === "/api" ||
          pathname.startsWith("/api/") ||
          pathname.startsWith("/_astro/")
        ) {
          next();
          return;
        }

        const locals = {
          publicSiteUrl: env.PUBLIC_SITE_URL,
        };

        void Promise.resolve(ssrHandler(req, res, next, locals)).catch((err) => {
          next(err);
        });
      });

      app.log.info(
        { clientDir, serverEntryPath },
        "Mounted Astro @astrojs/node SSR middleware"
      );
    } else {
      app.log.warn(
        { webDistDir },
        "Astro build artifacts not found; running API routes only (run `npm run build` first)"
      );
    }
  }

  return app;
}

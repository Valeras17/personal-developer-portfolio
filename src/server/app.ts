import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyCookie from "@fastify/cookie";
import fastifyHelmet from "@fastify/helmet";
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
import {
  assertArgon2idSupported,
  AuthError,
  authRoutes,
  LoginRateLimiter,
  type JwtConfig,
} from "./modules/auth/index.js";
import { CmsError, cmsRoutes } from "./modules/cms/index.js";
import {
  contactAdminRoutes,
  contactPublicRoutes,
  ContactRateLimiter,
} from "./modules/contact/index.js";
import { healthRoutes } from "./modules/health/routes.js";
import {
  MediaError,
  mediaRoutes,
  PrivateMediaStorage,
  type MediaLimitsConfig,
} from "./modules/media/index.js";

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
  /** Enable authentication routes (`/api/auth/*`); defaults to true when DB and JWT secret are configured. */
  enableAuth?: boolean;
  /** Enable private media routes (`/api/media/*` & `/api/admin/media/*`); defaults to true when auth and DB are enabled. */
  enableMedia?: boolean;
  /** Enable Admin CMS and Contact Inbox routes (`/api/admin/*`); defaults to true when auth and DB are enabled. */
  enableCms?: boolean;
  /** Enable public contact form submission endpoint (`POST /api/contact`); defaults to true when DB is enabled. */
  enableContact?: boolean;
  /** Optional externally managed DatabaseClient (primarily for integration tests). */
  dbClient?: DatabaseClient;
  /** Optional custom PrivateMediaStorage instance (primarily for isolated tests). */
  mediaStorage?: PrivateMediaStorage;
  /** Optional custom LoginRateLimiter instance (primarily for deterministic tests). */
  loginRateLimiter?: LoginRateLimiter;
  /** Optional custom ContactRateLimiter instance (primarily for deterministic tests). */
  contactRateLimiter?: ContactRateLimiter;
  /** Optional deterministic clock override for JWT / session tests. */
  authNow?: () => Date;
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
    enableAuth,
    enableMedia,
    enableCms,
    enableContact,
    dbClient: externalDbClient,
    mediaStorage: externalMediaStorage,
    loginRateLimiter: externalRateLimiter,
    contactRateLimiter: externalContactRateLimiter,
    authNow,
    logStream,
  } = options;

  const loggerConfig = createLoggerOptions({
    env,
    ...(logStream ? { stream: logStream } : {}),
  });

  const trustProxy =
    typeof env.TRUST_PROXY === "number"
      ? (_address: string, hop: number) => hop < (env.TRUST_PROXY as number)
      : env.TRUST_PROXY;

  const app = Fastify({
    trustProxy,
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

  // Apply core HTTP security headers while preserving same-origin inline PDF framing
  // and Astro 7 SSR inline hydration scripts (strict nonce CSP deferred to Task 7/8).
  await app.register(fastifyHelmet, {
    contentSecurityPolicy: false,
    frameguard: { action: "sameorigin" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    hsts: env.NODE_ENV === "production",
  });

  // Register official Fastify cookie plugin for HttpOnly refresh-token cookies.
  await app.register(fastifyCookie);

  // Centralized error handling logs full error context locally while returning sanitized responses.
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AuthError) {
      if (error.statusCode >= 500) {
        request.log.error({ err: error, code: error.code }, "Authentication infrastructure error");
      } else {
        request.log.warn({ code: error.code, statusCode: error.statusCode }, "Authentication request rejected");
      }
      return reply.code(error.statusCode).send({ error: error.message });
    }

    if (error instanceof MediaError) {
      if (error.statusCode >= 500) {
        request.log.error({ code: error.code, statusCode: error.statusCode }, "Media infrastructure error");
      } else {
        request.log.warn({ code: error.code, statusCode: error.statusCode }, "Media request rejected");
      }
      return reply.code(error.statusCode).send({ error: error.message });
    }

    if (error instanceof CmsError) {
      if (error.statusCode >= 500) {
        request.log.error({ code: error.code, statusCode: error.statusCode }, "CMS infrastructure error");
      } else {
        request.log.warn({ code: error.code, statusCode: error.statusCode }, "CMS request rejected");
      }
      return reply.code(error.statusCode).send({ error: error.message });
    }

    const fastifyCode = (error as { code?: unknown }).code;
    if (
      fastifyCode === "FST_REQ_FILE_TOO_LARGE" ||
      fastifyCode === "FST_FILES_LIMIT" ||
      fastifyCode === "FST_PARTS_LIMIT" ||
      fastifyCode === "FST_FIELDS_LIMIT" ||
      fastifyCode === "FST_INVALID_MULTIPART_CONTENT_TYPE"
    ) {
      const status = fastifyCode === "FST_REQ_FILE_TOO_LARGE" ? 413 : 400;
      request.log.warn({ code: fastifyCode, statusCode: status }, "Multipart upload rejected");
      return reply.code(status).send({
        error:
          status === 413
            ? "Uploaded file exceeds maximum allowed size"
            : "Invalid multipart upload request",
      });
    }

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

  const shouldEnableContact = enableContact ?? Boolean(activeDbClient);
  if (shouldEnableContact) {
    const ownsContactLimiter = !externalContactRateLimiter;
    const contactRateLimiter =
      externalContactRateLimiter ??
      new ContactRateLimiter({
        windowMs: env.CONTACT_RATE_LIMIT_WINDOW_MS,
        maxSubmissionsPerIp: env.CONTACT_RATE_LIMIT_MAX_IP,
        maxEntries: env.CONTACT_RATE_LIMIT_MAX_ENTRIES,
      });

    if (ownsContactLimiter) {
      app.addHook("onClose", async () => {
        contactRateLimiter.dispose();
      });
    }

    await app.register(contactPublicRoutes, {
      prefix: "/api",
      contactRateLimiter,
    });
  }

  const shouldEnableAuth =
    enableAuth ?? Boolean(activeDbClient && env.JWT_ACCESS_SECRET);

  // Decorate request auth state on the root Fastify instance so all encapsulated plugins
  // (including /api/auth/* and /api/admin/*) start with typed `null` values.
  app.decorateRequest("authUser", null);
  app.decorateRequest("authTokenClaims", null);

  if (shouldEnableAuth) {
    if (!env.JWT_ACCESS_SECRET) {
      throw new Error("Authentication is enabled, but JWT_ACCESS_SECRET is not configured");
    }

    // Fail fast at startup if the Node/OpenSSL build does not support Argon2id.
    await assertArgon2idSupported();

    const ownsRateLimiter = !externalRateLimiter;
    const loginRateLimiter =
      externalRateLimiter ??
      new LoginRateLimiter({
        windowMs: env.AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
        maxIpFailures: env.AUTH_LOGIN_RATE_LIMIT_MAX_IP,
        maxAccountFailures: env.AUTH_LOGIN_RATE_LIMIT_MAX_ACCOUNT,
        maxEntries: env.AUTH_LOGIN_RATE_LIMIT_MAX_ENTRIES,
      });

    if (ownsRateLimiter) {
      app.addHook("onClose", async () => {
        loginRateLimiter.dispose();
      });
    }

    const jwtConfig: JwtConfig = {
      secret: env.JWT_ACCESS_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      ...(authNow ? { now: authNow } : {}),
    };

    await app.register(authRoutes, {
      prefix: "/api/auth",
      env,
      jwtConfig,
      loginRateLimiter,
    });

    const shouldEnableMedia = enableMedia ?? Boolean(activeDbClient);
    const shouldEnableCms = enableCms ?? Boolean(activeDbClient);

    const mediaLimits: MediaLimitsConfig = {
      storageDir: env.MEDIA_STORAGE_DIR,
      maxImageBytes: env.MEDIA_MAX_IMAGE_BYTES,
      maxVideoBytes: env.MEDIA_MAX_VIDEO_BYTES,
      maxPdfBytes: env.MEDIA_MAX_PDF_BYTES,
      maxTotalBytes: env.MEDIA_MAX_TOTAL_BYTES,
      maxConcurrentUploads: env.MEDIA_MAX_CONCURRENT_UPLOADS,
    };

    const sharedMediaStorage =
      shouldEnableMedia || shouldEnableCms
        ? (externalMediaStorage ?? new PrivateMediaStorage(mediaLimits))
        : undefined;

    if (shouldEnableMedia && sharedMediaStorage) {
      await app.register(mediaRoutes, {
        prefix: "/api",
        limits: mediaLimits,
        jwtConfig,
        storage: sharedMediaStorage,
      });
    }

    if (shouldEnableCms && sharedMediaStorage) {
      await app.register(cmsRoutes, {
        prefix: "/api/admin",
        jwtConfig,
        mediaStorage: sharedMediaStorage,
      });
      await app.register(contactAdminRoutes, {
        prefix: "/api/admin",
        jwtConfig,
      });
    }
  }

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

        // Prevent search engines and proxies from indexing or caching the Admin CMS route.
        if (pathname === "/admin" || pathname.startsWith("/admin/")) {
          res.setHeader("X-Robots-Tag", "noindex, nofollow");
          res.setHeader("Cache-Control", "private, no-store");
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

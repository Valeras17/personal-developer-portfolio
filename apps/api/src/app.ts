import express, { type Express } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { ApiConfig } from "./config/env.js";
import type { AppDatabase } from "./db/client.js";
import { MongoConnectionService } from "./infra/mongodb.service.js";
import { createRequireOwnerAuth } from "./middleware/auth.middleware.js";
import { createRequireCsrf } from "./middleware/csrf.middleware.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import {
  AuthService,
  createAuthRouter,
  CsrfService,
  PasswordService,
  PreAuthTokenService,
  RecoveryCodesService,
  SecretCipherService,
  SessionService,
  TotpService,
} from "./modules/auth/index.js";
import { CloudDemoService, createAdminCloudDemoRouter } from "./modules/cloud-demo/index.js";
import {
  ContactService,
  createAdminContactRouter,
  createPublicContactRouter,
} from "./modules/contact/index.js";
import {
  ContentService,
  createAdminContentRouter,
  createPublicContentRouter,
} from "./modules/content/index.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import {
  createAdminMediaRouter,
  createPublicMediaRouter,
  LocalMediaStorageService,
  MediaService,
} from "./modules/media/index.js";
import {
  createAdminProjectsRouter,
  createPublicProjectsRouter,
  ProjectsService,
} from "./modules/projects/index.js";

const BYTES_PER_MB = 1024 * 1024;

export interface AppDependencies {
  db?: AppDatabase;
  passwordService?: PasswordService;
  totpService?: TotpService;
  recoveryCodesService?: RecoveryCodesService;
  sessionService?: SessionService;
  csrfService?: CsrfService;
  preAuthTokenService?: PreAuthTokenService;
  contentService?: ContentService;
  projectsService?: ProjectsService;
  mediaStorage?: LocalMediaStorageService;
  mediaService?: MediaService;
  contactService?: ContactService;
  mongoConnectionService?: MongoConnectionService;
  cloudDemoService?: CloudDemoService;
}

export function createApp(config: ApiConfig, deps: AppDependencies = {}): Express {
  const app = express();

  app.disable("x-powered-by");
  if (config.trustProxyHops > 0) {
    app.set("trust proxy", config.trustProxyHops);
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

  const mongoConnectionService =
    deps.mongoConnectionService ??
    new MongoConnectionService({
      uri: config.MONGODB_URI,
      dbName: config.MONGODB_DB_NAME,
      serverSelectionTimeoutMS: config.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
      connectTimeoutMS: config.MONGODB_CONNECT_TIMEOUT_MS,
      maxPoolSize: config.MONGODB_MAX_POOL_SIZE,
    });

  app.use(
    "/api/health",
    createHealthRouter(config, mongoConnectionService, {
      ...(deps.db ? { db: deps.db } : {}),
    }),
  );

  if (deps.db) {
    const passwordService = deps.passwordService ?? new PasswordService();
    const cipherService = new SecretCipherService(config.TOTP_ENCRYPTION_KEY);
    const totpService =
      deps.totpService ?? new TotpService(cipherService, { issuer: config.TOTP_ISSUER });
    const recoveryCodesService =
      deps.recoveryCodesService ?? new RecoveryCodesService(config.TOTP_ENCRYPTION_KEY);
    const sessionService =
      deps.sessionService ??
      new SessionService(deps.db, {
        sessionSecret: config.SESSION_SECRET,
        ttlHours: config.SESSION_TTL_HOURS,
      });
    const csrfService = deps.csrfService ?? new CsrfService(config.CSRF_SECRET);
    const preAuthTokenService =
      deps.preAuthTokenService ?? new PreAuthTokenService(config.SESSION_SECRET);

    const authService = new AuthService({
      db: deps.db,
      passwordService,
      totpService,
      recoveryCodesService,
      sessionService,
      preAuthTokenService,
    });

    const requireOwnerAuth = createRequireOwnerAuth(sessionService, config.SESSION_COOKIE_NAME);
    const requireCsrf = createRequireCsrf(csrfService, config.allowedOrigins);

    const mediaStorage =
      deps.mediaStorage ?? new LocalMediaStorageService(config.MEDIA_STORAGE_DIR);
    const contentService =
      deps.contentService ??
      new ContentService(deps.db, {
        publicSiteUrl: config.PUBLIC_SITE_URL,
        publicSiteUrlFile: config.PUBLIC_SITE_URL_FILE,
      });
    const projectsService = deps.projectsService ?? new ProjectsService(deps.db, mediaStorage);
    const mediaService =
      deps.mediaService ??
      new MediaService(deps.db, mediaStorage, {
        sizeLimits: {
          image: config.MAX_IMAGE_SIZE_MB * BYTES_PER_MB,
          document: config.MAX_DOCUMENT_SIZE_MB * BYTES_PER_MB,
          video: config.MAX_VIDEO_SIZE_MB * BYTES_PER_MB,
        },
      });
    const contactService = deps.contactService ?? new ContactService(deps.db);
    const cloudDemoService = deps.cloudDemoService ?? new CloudDemoService(mongoConnectionService);

    app.use(
      "/api/auth",
      createAuthRouter({
        config,
        authService,
        sessionService,
        csrfService,
      }),
    );

    // Public read-only content, projects, contact submission, and media delivery endpoints
    app.use("/api", createPublicContentRouter(contentService));
    app.use("/api/projects", createPublicProjectsRouter(projectsService));
    app.use("/api/contact", createPublicContactRouter({ config, contactService }));
    app.use(
      "/media",
      createPublicMediaRouter({
        mediaService,
        storage: mediaStorage,
        sessionService,
        sessionCookieName: config.SESSION_COOKIE_NAME,
      }),
    );

    // Owner-only admin content, projects, media, and contact inbox endpoints
    app.use(
      "/api/admin",
      createAdminContentRouter({
        contentService,
        requireOwnerAuth,
        requireCsrf,
      }),
    );
    app.use(
      "/api/admin/projects",
      createAdminProjectsRouter({
        projectsService,
        requireOwnerAuth,
        requireCsrf,
      }),
    );
    app.use(
      "/api/admin/media",
      createAdminMediaRouter({
        mediaService,
        storage: mediaStorage,
        sessionService,
        sessionCookieName: config.SESSION_COOKIE_NAME,
        requireOwnerAuth,
        requireCsrf,
      }),
    );
    app.use(
      "/api/admin/contact",
      createAdminContactRouter({
        contactService,
        requireOwnerAuth,
        requireCsrf,
      }),
    );
    app.use(
      "/api/admin/cloud-demo",
      createAdminCloudDemoRouter({
        cloudDemoService,
        requireOwnerAuth,
        requireCsrf,
      }),
    );
  }

  app.use("/api", notFoundHandler);
  app.use("/media", notFoundHandler);
  app.use(errorHandler);

  return app;
}

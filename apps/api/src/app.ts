import express, { type Express } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { ApiConfig } from "./config/env.js";
import type { AppDatabase } from "./db/client.js";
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
import { createHealthRouter } from "./modules/health/health.routes.js";

export interface AppDependencies {
  db?: AppDatabase;
  passwordService?: PasswordService;
  totpService?: TotpService;
  recoveryCodesService?: RecoveryCodesService;
  sessionService?: SessionService;
  csrfService?: CsrfService;
  preAuthTokenService?: PreAuthTokenService;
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

  app.use("/api/health", createHealthRouter(config));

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

    app.use(
      "/api/auth",
      createAuthRouter({
        config,
        authService,
        sessionService,
        csrfService,
      }),
    );
  }

  app.use("/api", notFoundHandler);
  app.use(errorHandler);

  return app;
}

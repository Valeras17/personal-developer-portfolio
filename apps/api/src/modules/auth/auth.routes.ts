import { Router } from "express";
import type { ApiConfig } from "../../config/env.js";
import { createRequireOwnerAuth } from "../../middleware/auth.middleware.js";
import { createOriginGuard, createRequireCsrf } from "../../middleware/csrf.middleware.js";
import {
  createAuthSessionRateLimiter,
  createLoginRateLimiter,
  createTwoFactorRateLimiter,
} from "../../middleware/rate-limit.middleware.js";
import { createAuthController } from "./auth.controller.js";
import type { AuthService } from "./auth.service.js";
import type { CsrfService } from "./csrf.service.js";
import type { SessionService } from "./session.service.js";

export interface AuthRouterDeps {
  config: ApiConfig;
  authService: AuthService;
  sessionService: SessionService;
  csrfService: CsrfService;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();
  const { config, sessionService, csrfService } = deps;

  const controller = createAuthController(deps);
  const requireOwnerAuth = createRequireOwnerAuth(sessionService, config.SESSION_COOKIE_NAME);
  const requireCsrf = createRequireCsrf(csrfService, config.allowedOrigins);
  const originGuard = createOriginGuard(config.allowedOrigins);

  const loginRateLimiter = createLoginRateLimiter(config);
  const twoFactorRateLimiter = createTwoFactorRateLimiter(config);
  const authSessionRateLimiter = createAuthSessionRateLimiter(config);

  router.post("/login", loginRateLimiter, originGuard, controller.login);
  router.post("/verify-2fa", twoFactorRateLimiter, originGuard, controller.verifyTwoFactor);
  router.get("/me", authSessionRateLimiter, requireOwnerAuth, controller.me);
  router.get("/csrf", authSessionRateLimiter, requireOwnerAuth, controller.csrf);
  router.post("/logout", authSessionRateLimiter, requireOwnerAuth, requireCsrf, controller.logout);

  return router;
}

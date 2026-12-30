import type { NextFunction, Request, Response } from "express";
import { loginRequestSchema, verifyTwoFactorRequestSchema } from "@portfolio/shared";
import type { ApiConfig } from "../../config/env.js";
import { AppError } from "../../middleware/error-handler.js";
import type { AuthService } from "./auth.service.js";
import {
  buildPreAuthCookieBaseOptions,
  buildPreAuthCookieOptions,
  buildSessionCookieBaseOptions,
  buildSessionCookieOptions,
  parseCookieHeader,
  PREAUTH_COOKIE_NAME,
} from "./cookies.js";
import type { CsrfService } from "./csrf.service.js";
import type { SessionService } from "./session.service.js";

export interface AuthControllerDeps {
  config: ApiConfig;
  authService: AuthService;
  sessionService: SessionService;
  csrfService: CsrfService;
}

export function createAuthController(deps: AuthControllerDeps) {
  const { config, authService, sessionService, csrfService } = deps;

  return {
    login: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = loginRequestSchema.parse(req.body);
        const result = await authService.login(input, {
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent") ?? null,
        });

        res.setHeader("Cache-Control", "no-store");

        if (result.stage === "requires_two_factor") {
          res.cookie(PREAUTH_COOKIE_NAME, result.preAuthToken, buildPreAuthCookieOptions(config));
          res.status(200).json({
            authenticated: false,
            requiresTwoFactor: true,
          });
          return;
        }

        res.clearCookie(PREAUTH_COOKIE_NAME, buildPreAuthCookieBaseOptions(config));
        res.cookie(
          config.SESSION_COOKIE_NAME,
          result.session.rawToken,
          buildSessionCookieOptions(config),
        );

        res.status(200).json({
          authenticated: true,
          owner: result.owner,
          session: {
            expiresAt: result.session.expiresAt.toISOString(),
          },
          ...(result.remainingRecoveryCodes !== undefined
            ? { remainingRecoveryCodes: result.remainingRecoveryCodes }
            : {}),
        });
      } catch (error) {
        next(error);
      }
    },

    verifyTwoFactor: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = verifyTwoFactorRequestSchema.parse(req.body);
        const cookies = parseCookieHeader(req.headers.cookie);
        const preAuthToken = cookies[PREAUTH_COOKIE_NAME];

        const result = await authService.verifyTwoFactor(preAuthToken, input, {
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent") ?? null,
        });

        res.setHeader("Cache-Control", "no-store");
        res.clearCookie(PREAUTH_COOKIE_NAME, buildPreAuthCookieBaseOptions(config));
        res.cookie(
          config.SESSION_COOKIE_NAME,
          result.session.rawToken,
          buildSessionCookieOptions(config),
        );

        res.status(200).json({
          authenticated: true,
          owner: result.owner,
          session: {
            expiresAt: result.session.expiresAt.toISOString(),
          },
          ...(result.remainingRecoveryCodes !== undefined
            ? { remainingRecoveryCodes: result.remainingRecoveryCodes }
            : {}),
        });
      } catch (error) {
        next(error);
      }
    },

    me: (req: Request, res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
        return;
      }

      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        authenticated: true,
        owner: req.auth.owner,
        session: {
          expiresAt: req.auth.session.expiresAt.toISOString(),
        },
      });
    },

    csrf: (req: Request, res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
        return;
      }

      const csrfToken = csrfService.generateToken(req.auth.session.id, req.auth.session.csrfSecret);

      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ csrfToken });
    },

    logout: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.auth) {
          next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
          return;
        }

        await sessionService.revokeSessionById(req.auth.session.id);
        res.setHeader("Cache-Control", "no-store");
        res.clearCookie(config.SESSION_COOKIE_NAME, buildSessionCookieBaseOptions(config));
        res.clearCookie(PREAUTH_COOKIE_NAME, buildPreAuthCookieBaseOptions(config));
        res.status(200).json({ ok: true });
      } catch (error) {
        next(error);
      }
    },
  };
}

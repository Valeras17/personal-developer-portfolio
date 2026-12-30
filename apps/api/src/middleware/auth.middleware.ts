import type { NextFunction, Request, Response } from "express";
import { parseCookieHeader } from "../modules/auth/cookies.js";
import type { SessionService, ValidatedSessionContext } from "../modules/auth/session.service.js";
import { AppError } from "./error-handler.js";

declare module "express-serve-static-core" {
  interface Request {
    auth?: ValidatedSessionContext;
  }
}

export function createRequireOwnerAuth(sessionService: SessionService, cookieName: string) {
  return async function requireOwnerAuth(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const rawToken = cookies[cookieName];

      if (!rawToken) {
        next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
        return;
      }

      const validated = await sessionService.validateSessionToken(rawToken);
      if (!validated) {
        next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
        return;
      }

      req.auth = validated;
      next();
    } catch (error) {
      next(error);
    }
  };
}

import type { NextFunction, Request, Response } from "express";
import type { CsrfService } from "../modules/auth/csrf.service.js";
import { AppError } from "./error-handler.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function normalizeOrigin(raw: string): string | null {
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function getRequestSelfOrigin(req: Request): string | null {
  const forwardedHost = req.headers["x-forwarded-host"];
  const hostHeader =
    (typeof forwardedHost === "string" ? forwardedHost.split(",")[0]?.trim() : undefined) ??
    req.headers.host;

  if (!hostHeader) {
    return null;
  }

  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto =
    (typeof forwardedProto === "string" ? forwardedProto.split(",")[0]?.trim() : undefined) ??
    req.protocol ??
    "http";

  return normalizeOrigin(`${proto}://${hostHeader}`);
}

export function isOriginAllowed(req: Request, allowedOrigins: readonly string[]): boolean {
  const rawOrigin = req.headers.origin;
  if (!rawOrigin || typeof rawOrigin !== "string") {
    return true;
  }

  const requestOrigin = normalizeOrigin(rawOrigin);
  if (!requestOrigin) {
    return false;
  }

  if (allowedOrigins.includes(requestOrigin)) {
    return true;
  }

  // Same-origin deployment behind Nginx + Cloudflare Tunnel: allow when Origin matches
  // the request's own Host / X-Forwarded-Host origin.
  const selfOrigin = getRequestSelfOrigin(req);
  return selfOrigin !== null && requestOrigin === selfOrigin;
}

export function createOriginGuard(allowedOrigins: readonly string[]) {
  return function originGuard(req: Request, _res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    if (!isOriginAllowed(req, allowedOrigins)) {
      next(new AppError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed."));
      return;
    }

    next();
  };
}

/**
 * Validates the session-bound CSRF token (`X-CSRF-Token`) on state-changing authenticated
 * requests (`POST`, `PUT`, `PATCH`, `DELETE`) along with defense-in-depth Origin checking.
 * Must be mounted AFTER `requireOwnerAuth`.
 */
export function createRequireCsrf(csrfService: CsrfService, allowedOrigins: readonly string[]) {
  return function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    if (!req.auth) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
      return;
    }

    if (!isOriginAllowed(req, allowedOrigins)) {
      next(new AppError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed."));
      return;
    }

    const tokenHeader = req.headers["x-csrf-token"];
    const candidateToken = typeof tokenHeader === "string" ? tokenHeader.trim() : "";

    const valid = csrfService.verifyToken(
      req.auth.session.id,
      req.auth.session.csrfSecret,
      candidateToken,
    );
    if (!valid) {
      next(new AppError(403, "CSRF_INVALID", "Invalid or missing CSRF token."));
      return;
    }

    next();
  };
}

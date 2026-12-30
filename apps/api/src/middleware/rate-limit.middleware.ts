import { rateLimit, type RateLimitRequestHandler } from "express-rate-limit";
import type { ApiConfig } from "../config/env.js";

function createJsonRateLimiter(windowMs: number, limit: number): RateLimitRequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      const retryAfterHeader = res.getHeader("Retry-After");
      const retryAfterSeconds =
        typeof retryAfterHeader === "number"
          ? retryAfterHeader
          : typeof retryAfterHeader === "string"
            ? Number.parseInt(retryAfterHeader, 10) || Math.ceil(windowMs / 1000)
            : Math.ceil(windowMs / 1000);

      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please try again later.",
          details: { retryAfterSeconds },
        },
      });
    },
  });
}

export function createLoginRateLimiter(
  config: Pick<ApiConfig, "RATE_LIMIT_LOGIN_WINDOW_MS" | "RATE_LIMIT_LOGIN_MAX">,
): RateLimitRequestHandler {
  return createJsonRateLimiter(config.RATE_LIMIT_LOGIN_WINDOW_MS, config.RATE_LIMIT_LOGIN_MAX);
}

export function createTwoFactorRateLimiter(
  config: Pick<ApiConfig, "RATE_LIMIT_2FA_WINDOW_MS" | "RATE_LIMIT_2FA_MAX">,
): RateLimitRequestHandler {
  return createJsonRateLimiter(config.RATE_LIMIT_2FA_WINDOW_MS, config.RATE_LIMIT_2FA_MAX);
}

export function createAuthSessionRateLimiter(
  config: Pick<ApiConfig, "RATE_LIMIT_AUTH_SESSION_WINDOW_MS" | "RATE_LIMIT_AUTH_SESSION_MAX">,
): RateLimitRequestHandler {
  return createJsonRateLimiter(
    config.RATE_LIMIT_AUTH_SESSION_WINDOW_MS,
    config.RATE_LIMIT_AUTH_SESSION_MAX,
  );
}

export function createContactRateLimiter(
  config: Pick<ApiConfig, "RATE_LIMIT_CONTACT_WINDOW_MS" | "RATE_LIMIT_CONTACT_MAX">,
): RateLimitRequestHandler {
  return createJsonRateLimiter(config.RATE_LIMIT_CONTACT_WINDOW_MS, config.RATE_LIMIT_CONTACT_MAX);
}

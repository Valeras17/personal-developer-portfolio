import crypto from "node:crypto";
import type { CookieSerializeOptions } from "@fastify/cookie";
import { REFRESH_COOKIE_PATH, REFRESH_TOKEN_TTL_SECONDS } from "./types.js";

/** Minimum expected opaque refresh token byte entropy (256 bits). */
const REFRESH_TOKEN_ENTROPY_BYTES = 32;

/**
 * Generates an opaque, cryptographically random 256-bit refresh token encoded as base64url.
 */
export function generateOpaqueRefreshToken(): string {
  return crypto.randomBytes(REFRESH_TOKEN_ENTROPY_BYTES).toString("base64url");
}

/**
 * Computes a deterministic 64-character SHA-256 hex digest for storing and looking up
 * opaque refresh tokens without ever persisting raw tokens in PostgreSQL.
 */
export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Basic structural sanity check on an incoming refresh token cookie value before DB lookup.
 */
export function isPlausibleRefreshToken(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 32 &&
    value.length <= 256 &&
    /^[A-Za-z0-9_-]+$/u.test(value)
  );
}

/**
 * Builds matching cookie attributes required for reliably clearing the refresh cookie on logout/error.
 */
export function buildClearRefreshCookieOptions(isProduction: boolean): CookieSerializeOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
  };
}

/**
 * Builds canonical cookie attributes for setting the HttpOnly refresh cookie,
 * derived from `buildClearRefreshCookieOptions` so set/clear attributes never drift.
 */
export function buildRefreshCookieOptions(isProduction: boolean): CookieSerializeOptions {
  return {
    ...buildClearRefreshCookieOptions(isProduction),
    maxAge: REFRESH_TOKEN_TTL_SECONDS,
  };
}

import { roleNameEnum, type RoleName } from "../../db/schema.js";

/** Canonical auth role names derived directly from PostgreSQL `role_name` enum. */
export const CANONICAL_ROLES: readonly RoleName[] = roleNameEnum.enumValues;

/** Short-lived access JWT lifetime: exactly 15 minutes (900 seconds). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Opaque refresh token session lifetime: exactly 7 days (604800 seconds). */
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
export const REFRESH_TOKEN_TTL_MS = REFRESH_TOKEN_TTL_SECONDS * 1000;

/** Cookie name scoped strictly to `/api/auth` for refresh & logout. */
export const REFRESH_COOKIE_NAME = "portfolio_refresh_token";
export const REFRESH_COOKIE_PATH = "/api/auth";

/** Narrow union for auditable refresh-session revocation causes. */
export type RefreshRevocationReason =
  | "logout"
  | "reuse_detected"
  | "expired"
  | "user_inactive";

/** Non-sensitive request transport metadata recorded with refresh sessions. */
export interface RequestClientContext {
  clientIp?: string | undefined;
  userAgent?: string | undefined;
}

/**
 * Publicly safe authenticated user representation returned by auth endpoints.
 * Strictly excludes passwordHash, tokenHash, and internal security fields.
 */
export interface PublicAuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  roles: RoleName[];
}

/**
 * Typed domain/security error carrying an HTTP status code and safe public message.
 */
export class AuthError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Raised when attempting to bootstrap or assign a second OWNER account.
 */
export class OwnerAlreadyExistsError extends Error {
  constructor(message = "An OWNER account already exists. Refusing to create another OWNER.") {
    super(message);
    this.name = "OwnerAlreadyExistsError";
  }
}

/**
 * Normalizes an email address deterministically for storage, lookup, and rate limiting.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

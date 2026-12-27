import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import type { RoleName } from "../../db/schema.js";
import { verifyAccessToken, type JwtConfig, type VerifiedAccessToken } from "./jwt.js";
import { getActiveAuthenticatedUser } from "./service.js";
import { AuthError, type PublicAuthenticatedUser } from "./types.js";

declare module "fastify" {
  interface FastifyRequest {
    authUser: PublicAuthenticatedUser | null;
    authTokenClaims: VerifiedAccessToken | null;
  }
}

/**
 * Strictly extracts a Bearer JWT from the HTTP `Authorization` header.
 * Never falls back to query strings, cookies, or request bodies.
 */
export function extractBearerToken(authorizationHeader: string | string[] | undefined): string {
  if (typeof authorizationHeader !== "string") {
    throw new AuthError(401, "MISSING_TOKEN", "Authentication required");
  }

  const match = /^Bearer (\S+)$/u.exec(authorizationHeader.trim());
  if (!match || !match[1]) {
    throw new AuthError(401, "INVALID_AUTH_HEADER", "Invalid authorization header");
  }

  return match[1];
}

/**
 * Fastify `preHandler` enforcing strict HS256 JWT verification AND re-checking
 * authoritative user status & server-side roles in PostgreSQL.
 */
export function createRequireAuth(jwtConfig: JwtConfig): preHandlerHookHandler {
  return async function requireAuth(request: FastifyRequest): Promise<void> {
    if (!request.server.db) {
      throw new AuthError(503, "AUTH_UNAVAILABLE", "Authentication service unavailable");
    }

    const rawToken = extractBearerToken(request.headers.authorization);
    const claims = await verifyAccessToken(rawToken, jwtConfig);

    const activeUser = await getActiveAuthenticatedUser(request.server.db, claims.sub);
    if (!activeUser) {
      throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
    }

    // Ensure every role asserted in the JWT is still legitimately assigned to the user in DB.
    const dbRoleSet = new Set(activeUser.roles);
    for (const claimedRole of claims.roles) {
      if (!dbRoleSet.has(claimedRole)) {
        throw new AuthError(401, "STALE_ROLES", "Invalid or expired authentication token");
      }
    }

    request.authUser = activeUser;
    request.authTokenClaims = claims;
  };
}

/**
 * Explicit role-based guard factory for future protected CMS/admin routes.
 * Evaluates authoritative server-side `request.authUser.roles` only.
 */
export function requireRoles(allowedRoles: readonly RoleName[]): preHandlerHookHandler {
  const allowed = new Set<RoleName>(allowedRoles);
  return async function enforceRoles(request: FastifyRequest): Promise<void> {
    if (!request.authUser) {
      throw new AuthError(401, "UNAUTHENTICATED", "Authentication required");
    }

    const hasPermittedRole = request.authUser.roles.some((role) => allowed.has(role));
    if (!hasPermittedRole) {
      throw new AuthError(403, "FORBIDDEN", "Insufficient permissions");
    }
  };
}

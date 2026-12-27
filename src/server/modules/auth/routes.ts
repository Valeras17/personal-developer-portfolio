import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppEnv } from "../../config/env.js";
import { assertTrustedOrigin } from "./csrf.js";
import { createRequireAuth } from "./guards.js";
import type { JwtConfig } from "./jwt.js";
import { MAX_PASSWORD_BYTES } from "./password.js";
import type { LoginRateLimiter } from "./rate-limiter.js";
import {
  loginWithPassword,
  revokeRefreshSessionByToken,
  rotateRefreshSession,
} from "./service.js";
import { buildClearRefreshCookieOptions, buildRefreshCookieOptions } from "./tokens.js";
import { AuthError, REFRESH_COOKIE_NAME, type RequestClientContext } from "./types.js";

const loginBodySchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z
      .string()
      .min(1)
      .refine((value) => Buffer.byteLength(value, "utf8") <= MAX_PASSWORD_BYTES, {
        message: "Invalid credentials",
      }),
  })
  .strict();

export interface AuthRoutesOptions {
  env: AppEnv;
  jwtConfig: JwtConfig;
  loginRateLimiter: LoginRateLimiter;
}

function containsRefreshTokenKey(record: unknown): boolean {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return false;
  }
  return "refreshToken" in record || "refresh_token" in record;
}

/**
 * Rejects attempts to pass refresh tokens through query parameters or request bodies
 * so refresh/logout remain strictly cookie-only.
 */
function assertNoNonCookieRefreshToken(request: FastifyRequest): void {
  if (containsRefreshTokenKey(request.query) || containsRefreshTokenKey(request.body)) {
    throw new AuthError(
      400,
      "COOKIE_ONLY_TOKEN",
      "Refresh tokens are accepted via HttpOnly cookie only"
    );
  }
}

function extractClientContext(request: FastifyRequest): RequestClientContext {
  return {
    clientIp: request.ip,
    userAgent:
      typeof request.headers["user-agent"] === "string"
        ? request.headers["user-agent"]
        : undefined,
  };
}

/**
 * Modular Fastify plugin exposing `/api/auth/login`, `/api/auth/refresh`,
 * `/api/auth/logout`, and `/api/auth/me`.
 */
export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (app, options) => {
  const { env, jwtConfig, loginRateLimiter } = options;
  const isProduction = env.NODE_ENV === "production";
  const requireAuth = createRequireAuth(jwtConfig);

  // Prevent browsers and proxies from caching any authentication response.
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("Cache-Control", "no-store");
    reply.header("Pragma", "no-cache");
    return payload;
  });

  app.post("/login", async (request, reply) => {
    if (!app.db) {
      throw new AuthError(503, "AUTH_UNAVAILABLE", "Authentication service unavailable");
    }

    const parsed = loginBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid email or password format" });
    }

    const { email, password } = parsed.data;
    const clientCtx = extractClientContext(request);

    // Atomically reserve an in-flight rate-limit slot BEFORE awaiting DB or Argon2id.
    const attempt = loginRateLimiter.acquireAttempt(clientCtx.clientIp ?? "", email);
    if (!attempt.allowed) {
      reply.header("Retry-After", String(attempt.retryAfterSeconds));
      return reply.code(429).send({
        error: "Too many authentication attempts. Please try again later.",
      });
    }

    try {
      const session = await loginWithPassword(
        app.db,
        {
          email,
          password,
          ...clientCtx,
        },
        jwtConfig
      );

      attempt.commitSuccess();

      reply.setCookie(
        REFRESH_COOKIE_NAME,
        session.refreshToken,
        buildRefreshCookieOptions(isProduction)
      );

      return reply.code(200).send({
        accessToken: session.accessToken,
        tokenType: "Bearer",
        expiresIn: session.expiresInSeconds,
        user: session.user,
      });
    } catch (error) {
      if (error instanceof AuthError && error.statusCode === 401) {
        attempt.commitFailure();
        return reply.code(401).send({ error: "Invalid email or password" });
      }
      attempt.abort();
      throw error;
    }
  });

  app.post("/refresh", async (request, reply) => {
    if (!app.db) {
      throw new AuthError(503, "AUTH_UNAVAILABLE", "Authentication service unavailable");
    }

    assertTrustedOrigin(request.headers, env.PUBLIC_SITE_URL, request.raw.rawHeaders);
    assertNoNonCookieRefreshToken(request);

    const rawRefreshToken = request.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawRefreshToken) {
      reply.clearCookie(REFRESH_COOKIE_NAME, buildClearRefreshCookieOptions(isProduction));
      return reply.code(401).send({ error: "Invalid or expired session" });
    }

    try {
      const rotated = await rotateRefreshSession(
        app.db,
        {
          rawRefreshToken,
          ...extractClientContext(request),
        },
        jwtConfig
      );

      reply.setCookie(
        REFRESH_COOKIE_NAME,
        rotated.refreshToken,
        buildRefreshCookieOptions(isProduction)
      );

      return reply.code(200).send({
        accessToken: rotated.accessToken,
        tokenType: "Bearer",
        expiresIn: rotated.expiresInSeconds,
        user: rotated.user,
      });
    } catch (error) {
      if (error instanceof AuthError && error.statusCode === 401) {
        if (error.code === "REFRESH_TOKEN_REUSE") {
          request.log.warn(
            { event: "refresh_token_reuse_detected" },
            "Refresh token reuse detected; revoked entire token family"
          );
        }
        reply.clearCookie(REFRESH_COOKIE_NAME, buildClearRefreshCookieOptions(isProduction));
        return reply.code(401).send({ error: "Invalid or expired session" });
      }
      throw error;
    }
  });

  app.post("/logout", async (request, reply) => {
    if (!app.db) {
      throw new AuthError(503, "AUTH_UNAVAILABLE", "Authentication service unavailable");
    }

    assertTrustedOrigin(request.headers, env.PUBLIC_SITE_URL, request.raw.rawHeaders);
    assertNoNonCookieRefreshToken(request);

    const rawRefreshToken = request.cookies?.[REFRESH_COOKIE_NAME];
    if (rawRefreshToken) {
      await revokeRefreshSessionByToken(app.db, rawRefreshToken);
    }

    reply.clearCookie(REFRESH_COOKIE_NAME, buildClearRefreshCookieOptions(isProduction));
    return reply.code(200).send({ status: "logged_out" });
  });

  app.get("/me", { preHandler: requireAuth }, async (request, reply) => {
    return reply.code(200).send({
      user: request.authUser,
    });
  });
};

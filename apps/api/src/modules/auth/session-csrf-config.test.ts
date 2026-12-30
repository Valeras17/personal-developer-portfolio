import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../config/env.js";
import { errorHandler } from "../../middleware/error-handler.js";
import { parseCookieHeader } from "./cookies.js";
import { CsrfService } from "./csrf.service.js";
import { PreAuthTokenService } from "./preauth-token.service.js";

const SECRET_A = crypto.randomBytes(32).toString("hex");
const SECRET_B = crypto.randomBytes(32).toString("hex");

describe("Auth config, CSRF, PreAuth token, and error boundary unit tests", () => {
  it("enforces secure cookie and strong secret requirements in production config", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        COOKIE_SECURE: "false",
        SESSION_SECRET: SECRET_A,
        CSRF_SECRET: SECRET_B,
      }),
    ).toThrow(/COOKIE_SECURE cannot be false in production/i);

    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        SESSION_SECRET: "short",
        CSRF_SECRET: SECRET_B,
      }),
    ).toThrow(/SESSION_SECRET/i);

    const prod = loadConfig({
      NODE_ENV: "production",
      SESSION_SECRET: SECRET_A,
      CSRF_SECRET: SECRET_B,
      TRUST_PROXY_HOPS: "2",
      PUBLIC_SITE_URL: "https://portfolio.example.com",
      ALLOWED_ORIGINS: "https://preview.example.com",
    });

    expect(prod.cookieSecure).toBe(true);
    expect(prod.trustProxyHops).toBe(2);
    expect(prod.allowedOrigins).toEqual([
      "https://portfolio.example.com",
      "https://preview.example.com",
    ]);
  });

  it("derives session-bound CSRF tokens and rejects mismatched or tampered tokens", () => {
    const csrf = new CsrfService(SECRET_A);
    const token1 = csrf.generateToken("session-1", "secret-1");
    const token2 = csrf.generateToken("session-2", "secret-2");

    expect(token1).toMatch(/^[0-9a-f]{64}$/);
    expect(token1).not.toBe("secret-1");
    expect(token1).not.toBe(token2);

    expect(csrf.verifyToken("session-1", "secret-1", token1)).toBe(true);
    expect(csrf.verifyToken("session-1", "secret-1", token2)).toBe(false);
    expect(csrf.verifyToken("session-2", "secret-1", token1)).toBe(false);
    expect(csrf.verifyToken("session-1", "secret-1", "")).toBe(false);
    expect(csrf.verifyToken("session-1", "secret-1", "not-hex")).toBe(false);
    expect(() => new CsrfService("too-short")).toThrow();
  });

  it("issues and verifies signed pre-auth tokens and rejects expired or tampered ones", () => {
    const preAuth = new PreAuthTokenService(SECRET_A, 60_000);
    const now = 1_767_110_400_000;
    const token = preAuth.issue("owner-uuid-1", now);

    const valid = preAuth.verify(token, now + 30_000);
    expect(valid?.ownerUserId).toBe("owner-uuid-1");

    // Expired
    expect(preAuth.verify(token, now + 60_001)).toBeNull();
    // Tampered
    expect(preAuth.verify(`${token}x`, now + 1000)).toBeNull();
    // Wrong signing key
    const otherPreAuth = new PreAuthTokenService(SECRET_B, 60_000);
    expect(otherPreAuth.verify(token, now + 1000)).toBeNull();
    expect(preAuth.verify(null)).toBeNull();
  });

  it("parses HTTP Cookie headers safely", () => {
    expect(parseCookieHeader(undefined)).toEqual({});
    expect(parseCookieHeader("a=1; portfolio_session=tok%2B123; malformed; b=2")).toEqual({
      a: "1",
      portfolio_session: "tok+123",
      b: "2",
    });
  });

  it("never leaks internal stack traces or secret messages on unexpected 500 errors", async () => {
    const app = express();
    app.get("/boom", () => {
      throw new Error("FATAL database secret_password_12345 failure");
    });
    app.use(errorHandler);

    const res = await request(app).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred.",
      },
    });
    expect(JSON.stringify(res.body)).not.toContain("secret_password_12345");
    expect(JSON.stringify(res.body)).not.toContain("Error:");
  });
});

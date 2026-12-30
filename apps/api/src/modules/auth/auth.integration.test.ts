import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { generate } from "otplib";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig, type ApiConfig } from "../../config/env.js";
import {
  createDb,
  type DatabaseHandle,
  ownerRecoveryCodes,
  ownerUsers,
  runMigrations,
  sessions,
} from "../../db/index.js";
import {
  bootstrapOwner,
  PasswordService,
  PREAUTH_COOKIE_NAME,
  RecoveryCodesService,
  SecretCipherService,
  SessionService,
  TotpService,
} from "./index.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

const TEST_TOTP_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_CSRF_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_OWNER_PASSWORD = "AuthApi!Owner#Password2026";

function extractCookieValue(setCookieHeaders: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  const match = list.find((h) => h.startsWith(`${name}=`));
  if (!match) {
    return "";
  }
  const firstSegment = match.split(";")[0] ?? "";
  return firstSegment.slice(name.length + 1);
}

function getSetCookieList(headers: Record<string, unknown>): string[] {
  const raw = headers["set-cookie"];
  if (Array.isArray(raw)) {
    return raw.map(String);
  }
  return raw ? [String(raw)] : [];
}

describeDb("Authentication API, Sessions, CSRF & Rate Limiting (Supertest + PostgreSQL 18)", () => {
  let handle: DatabaseHandle;
  let config: ApiConfig;
  let passwordService: PasswordService;
  let cipherService: SecretCipherService;
  let totpService: TotpService;
  let recoveryCodesService: RecoveryCodesService;
  let sessionService: SessionService;

  beforeAll(async () => {
    handle = createDb(testDatabaseUrl!);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await handle.db.execute(sql`CREATE SCHEMA public`);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await runMigrations(handle.db);

    config = loadConfig({
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      TOTP_ENCRYPTION_KEY: TEST_TOTP_KEY_HEX,
      SESSION_SECRET: TEST_SESSION_SECRET,
      CSRF_SECRET: TEST_CSRF_SECRET,
      SESSION_COOKIE_NAME: "portfolio_session",
      SESSION_TTL_HOURS: "24",
      COOKIE_SECURE: "auto",
      COOKIE_SAMESITE: "lax",
      PUBLIC_SITE_URL: "http://127.0.0.1:3000",
      RATE_LIMIT_LOGIN_MAX: "100",
      RATE_LIMIT_2FA_MAX: "100",
      RATE_LIMIT_AUTH_SESSION_MAX: "200",
    });

    passwordService = new PasswordService();
    cipherService = new SecretCipherService(TEST_TOTP_KEY_HEX);
    totpService = new TotpService(cipherService);
    recoveryCodesService = new RecoveryCodesService(TEST_TOTP_KEY_HEX);
    sessionService = new SessionService(handle.db, {
      sessionSecret: TEST_SESSION_SECRET,
      ttlHours: 24,
    });
  });

  beforeEach(async () => {
    await handle.db.delete(sessions);
    await handle.db.delete(ownerRecoveryCodes);
    await handle.db.delete(ownerUsers);
  });

  afterAll(async () => {
    if (handle) {
      await handle.close();
    }
  });

  async function seedOwner() {
    return bootstrapOwner(
      handle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: "valera_owner",
        email: "owner@portfolio.dev",
        password: TEST_OWNER_PASSWORD,
      },
    );
  }

  function makeApp(overrides: Partial<NodeJS.ProcessEnv> = {}) {
    const appConfig =
      Object.keys(overrides).length > 0
        ? loadConfig({
            NODE_ENV: "test",
            DATABASE_URL: testDatabaseUrl,
            TOTP_ENCRYPTION_KEY: TEST_TOTP_KEY_HEX,
            SESSION_SECRET: TEST_SESSION_SECRET,
            CSRF_SECRET: TEST_CSRF_SECRET,
            PUBLIC_SITE_URL: "http://127.0.0.1:3000",
            ...overrides,
          })
        : config;

    return createApp(appConfig, {
      db: handle.db,
      passwordService,
      totpService,
      recoveryCodesService,
      sessionService,
    });
  }

  it("rejects login cleanly when no Owner exists without revealing account absence", async () => {
    const app = makeApp();

    const noOwnerRes = await request(app).post("/api/auth/login").send({
      identifier: "nonexistent@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
    });

    expect(noOwnerRes.status).toBe(401);
    expect(noOwnerRes.body).toEqual({
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Invalid credentials.",
      },
    });

    await seedOwner();
    const wrongPassRes = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: "Wrong!Password#2026",
    });

    expect(wrongPassRes.status).toBe(401);
    expect(wrongPassRes.body).toEqual(noOwnerRes.body);
  });

  it("completes two-step password + TOTP login, enforces 2FA before session creation, and secures cookies & DB storage", async () => {
    const owner = await seedOwner();
    const app = makeApp();

    // Step 1: password only -> pre-auth challenge, NO PostgreSQL session created
    const step1 = await request(app).post("/api/auth/login").send({
      identifier: "valera_owner",
      password: TEST_OWNER_PASSWORD,
    });

    expect(step1.status).toBe(200);
    expect(step1.body).toEqual({
      authenticated: false,
      requiresTwoFactor: true,
    });

    const step1Cookies = getSetCookieList(step1.headers);
    const preAuthToken = extractCookieValue(step1Cookies, PREAUTH_COOKIE_NAME);
    expect(preAuthToken.length).toBeGreaterThan(20);
    expect(extractCookieValue(step1Cookies, "portfolio_session")).toBe("");

    // Zero session rows exist after password alone
    expect(await handle.db.select().from(sessions)).toHaveLength(0);

    // Pre-auth cookie MUST NOT grant access to protected endpoints
    const meWithPreAuth = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `${PREAUTH_COOKIE_NAME}=${preAuthToken}`);
    expect(meWithPreAuth.status).toBe(401);

    // Wrong TOTP fails cleanly and creates no session
    const bad2fa = await request(app)
      .post("/api/auth/verify-2fa")
      .set("Cookie", `${PREAUTH_COOKIE_NAME}=${preAuthToken}`)
      .send({ totpCode: "000000" });
    expect(bad2fa.status).toBe(401);
    expect(await handle.db.select().from(sessions)).toHaveLength(0);

    // Step 2: valid TOTP code completes login and creates verified PostgreSQL session
    const validTotp = await generate({ secret: owner.manualTotpSecret });
    const step2 = await request(app)
      .post("/api/auth/verify-2fa")
      .set("Cookie", `${PREAUTH_COOKIE_NAME}=${preAuthToken}`)
      .send({ totpCode: validTotp });

    expect(step2.status).toBe(200);
    expect(step2.body.authenticated).toBe(true);
    expect(step2.body.owner).toEqual({
      id: owner.ownerId,
      username: "valera_owner",
      email: "owner@portfolio.dev",
    });

    const step2Cookies = getSetCookieList(step2.headers);
    const rawSessionToken = extractCookieValue(step2Cookies, "portfolio_session");
    expect(rawSessionToken.length).toBeGreaterThanOrEqual(40);

    const sessionCookieHeader = step2Cookies.find((c) => c.startsWith("portfolio_session=")) ?? "";
    expect(sessionCookieHeader).toContain("HttpOnly");
    expect(sessionCookieHeader).toContain("SameSite=Lax");
    expect(sessionCookieHeader).toContain("Path=/");

    // Never expose session token or DB hashes in response body
    const bodyText = JSON.stringify(step2.body);
    expect(bodyText).not.toContain(rawSessionToken);
    expect(bodyText).not.toContain("passwordHash");
    expect(bodyText).not.toContain("totpSecret");

    // Verify PostgreSQL stores ONLY hashed token + two_factor_verified = true
    const dbSessions = await handle.db.select().from(sessions);
    expect(dbSessions).toHaveLength(1);
    expect(dbSessions[0]!.twoFactorVerified).toBe(true);
    expect(dbSessions[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(dbSessions[0]!.tokenHash).not.toBe(rawSessionToken);
    expect(dbSessions[0]!.revokedAt).toBeNull();

    // Authenticated GET /api/auth/me works with session cookie (no CSRF required for GET)
    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `portfolio_session=${rawSessionToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.authenticated).toBe(true);
    expect(meRes.body.owner.username).toBe("valera_owner");
    expect(JSON.stringify(meRes.body)).not.toContain(rawSessionToken);
    expect(JSON.stringify(meRes.body)).not.toContain(dbSessions[0]!.tokenHash);
    expect(JSON.stringify(meRes.body)).not.toContain(dbSessions[0]!.csrfSecret);
  });

  it("supports recovery-code login, rejects reuse, and guarantees single winner under concurrent recovery-code logins", async () => {
    const owner = await seedOwner();
    const app = makeApp();
    const [code1, code2] = owner.recoveryCodes as [string, string];

    // Invalid recovery code fails
    const invalidRes = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
      recoveryCode: "ZZZZ-ZZZZ-ZZZZ",
    });
    expect(invalidRes.status).toBe(401);

    // Valid recovery code succeeds once
    const firstUse = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
      recoveryCode: code1,
    });
    expect(firstUse.status).toBe(200);
    expect(firstUse.body.authenticated).toBe(true);
    expect(firstUse.body.remainingRecoveryCodes).toBe(9);

    // Reusing the same recovery code is rejected
    const reuseRes = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
      recoveryCode: code1,
    });
    expect(reuseRes.status).toBe(401);

    // 8 concurrent login attempts with the exact same second recovery code -> strictly 1 succeeds
    const concurrentResponses = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app).post("/api/auth/login").send({
          identifier: "owner@portfolio.dev",
          password: TEST_OWNER_PASSWORD,
          recoveryCode: code2,
        }),
      ),
    );

    const okCount = concurrentResponses.filter((r) => r.status === 200).length;
    const rejectedCount = concurrentResponses.filter((r) => r.status === 401).length;
    expect(okCount).toBe(1);
    expect(rejectedCount).toBe(7);
  });

  it("enforces session expiration, revocation, two_factor_verified flag, and CSRF token/origin protection on logout", async () => {
    const owner = await seedOwner();
    const app = makeApp();

    // Create two independent sessions (A and B) via single-step TOTP login
    const totpCode = await generate({ secret: owner.manualTotpSecret });
    const loginA = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
      totpCode,
    });
    const loginB = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
      totpCode,
    });

    const tokenA = extractCookieValue(getSetCookieList(loginA.headers), "portfolio_session");
    const tokenB = extractCookieValue(getSetCookieList(loginB.headers), "portfolio_session");

    // Fetch CSRF tokens for both sessions
    const csrfA = await request(app)
      .get("/api/auth/csrf")
      .set("Cookie", `portfolio_session=${tokenA}`);
    const csrfB = await request(app)
      .get("/api/auth/csrf")
      .set("Cookie", `portfolio_session=${tokenB}`);

    expect(csrfA.status).toBe(200);
    expect(csrfB.status).toBe(200);
    expect(csrfA.body.csrfToken).not.toBe(tokenA);
    expect(csrfA.body.csrfToken).not.toBe(csrfB.body.csrfToken);

    // Missing CSRF token -> 403
    const logoutNoCsrf = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `portfolio_session=${tokenA}`);
    expect(logoutNoCsrf.status).toBe(403);
    expect(logoutNoCsrf.body.error.code).toBe("CSRF_INVALID");

    // Invalid CSRF token -> 403
    const logoutBadCsrf = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `portfolio_session=${tokenA}`)
      .set("X-CSRF-Token", "0".repeat(64));
    expect(logoutBadCsrf.status).toBe(403);

    // Cross-session CSRF token (B's token sent with A's cookie) -> 403
    const logoutWrongSessionCsrf = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `portfolio_session=${tokenA}`)
      .set("X-CSRF-Token", csrfB.body.csrfToken);
    expect(logoutWrongSessionCsrf.status).toBe(403);

    // Cross-site Origin rejected -> 403
    const logoutBadOrigin = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `portfolio_session=${tokenA}`)
      .set("Origin", "https://attacker.example")
      .set("X-CSRF-Token", csrfA.body.csrfToken);
    expect(logoutBadOrigin.status).toBe(403);
    expect(logoutBadOrigin.body.error.code).toBe("ORIGIN_NOT_ALLOWED");

    // Valid CSRF + same-origin Cloudflare Quick Tunnel forwarded host -> 200 logout
    const logoutOk = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `portfolio_session=${tokenA}`)
      .set("Origin", "https://demo-tunnel.trycloudflare.com")
      .set("X-Forwarded-Proto", "https")
      .set("X-Forwarded-Host", "demo-tunnel.trycloudflare.com")
      .set("X-CSRF-Token", csrfA.body.csrfToken);

    expect(logoutOk.status).toBe(200);
    expect(logoutOk.body).toEqual({ ok: true });

    // Cookie cleared with matching attributes
    const clearHeader =
      getSetCookieList(logoutOk.headers).find((c) => c.startsWith("portfolio_session=")) ?? "";
    expect(clearHeader).toContain("portfolio_session=;");
    expect(clearHeader).toContain("HttpOnly");
    expect(clearHeader).toContain("Path=/");
    expect(clearHeader).toContain("SameSite=Lax");

    // Revoked session A can no longer access /api/auth/me
    const meAfterLogoutA = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `portfolio_session=${tokenA}`);
    expect(meAfterLogoutA.status).toBe(401);

    // Session B is still valid until expired or revoked
    const meB = await request(app).get("/api/auth/me").set("Cookie", `portfolio_session=${tokenB}`);
    expect(meB.status).toBe(200);

    // Expired session rejected
    const tokenBHash = sessionService.hashToken(tokenB);
    await handle.db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 10_000) })
      .where(eq(sessions.tokenHash, tokenBHash));

    const meExpiredB = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `portfolio_session=${tokenB}`);
    expect(meExpiredB.status).toBe(401);

    // Restore expiry but flip two_factor_verified = false -> still rejected
    await handle.db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + 60_000), twoFactorVerified: false })
      .where(eq(sessions.tokenHash, tokenBHash));

    const meUnverified2fa = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `portfolio_session=${tokenB}`);
    expect(meUnverified2fa.status).toBe(401);

    // Invalid cookie rejected
    const meInvalid = await request(app)
      .get("/api/auth/me")
      .set("Cookie", "portfolio_session=totally-invalid-token-value-12345678901234567890");
    expect(meInvalid.status).toBe(401);
  });

  it("revokes all Owner sessions via SessionService.revokeAllOwnerSessions", async () => {
    const owner = await seedOwner();
    const s1 = await sessionService.createVerifiedSession(owner.ownerId);
    const s2 = await sessionService.createVerifiedSession(owner.ownerId);

    expect(await sessionService.validateSessionToken(s1.rawToken)).not.toBeNull();
    expect(await sessionService.validateSessionToken(s2.rawToken)).not.toBeNull();

    const revokedCount = await sessionService.revokeAllOwnerSessions(owner.ownerId);
    expect(revokedCount).toBe(2);

    expect(await sessionService.validateSessionToken(s1.rawToken)).toBeNull();
    expect(await sessionService.validateSessionToken(s2.rawToken)).toBeNull();
  });

  it("enforces login and 2FA rate limits with HTTP 429 and Retry-After without leaking account existence", async () => {
    await seedOwner();
    const strictApp = makeApp({
      RATE_LIMIT_LOGIN_WINDOW_MS: "60000",
      RATE_LIMIT_LOGIN_MAX: "2",
      RATE_LIMIT_2FA_WINDOW_MS: "60000",
      RATE_LIMIT_2FA_MAX: "2",
    });

    // 1st attempt (real account, wrong password) -> 401
    const r1 = await request(strictApp)
      .post("/api/auth/login")
      .send({ identifier: "owner@portfolio.dev", password: "Wrong!Password#1" });
    expect(r1.status).toBe(401);

    // 2nd attempt (nonexistent account) -> 401
    const r2 = await request(strictApp)
      .post("/api/auth/login")
      .send({ identifier: "ghost@portfolio.dev", password: "Wrong!Password#2" });
    expect(r2.status).toBe(401);

    // 3rd attempt -> HTTP 429 with Retry-After & generic message
    const r3 = await request(strictApp)
      .post("/api/auth/login")
      .send({ identifier: "owner@portfolio.dev", password: TEST_OWNER_PASSWORD });
    expect(r3.status).toBe(429);
    expect(r3.headers["retry-after"]).toBeDefined();
    expect(r3.body.error.code).toBe("RATE_LIMITED");
    expect(r3.body.error.details.retryAfterSeconds).toBeGreaterThan(0);

    // Independent 2FA endpoint rate limit -> 3rd attempt returns HTTP 429
    const v1 = await request(strictApp).post("/api/auth/verify-2fa").send({ totpCode: "111111" });
    const v2 = await request(strictApp).post("/api/auth/verify-2fa").send({ totpCode: "222222" });
    const v3 = await request(strictApp).post("/api/auth/verify-2fa").send({ totpCode: "333333" });

    expect(v1.status).toBe(401);
    expect(v2.status).toBe(401);
    expect(v3.status).toBe(429);
    expect(v3.headers["retry-after"]).toBeDefined();
    expect(v3.body.error.code).toBe("RATE_LIMITED");
  });

  it("rejects malformed payloads with HTTP 400 and unauthenticated protected endpoints with HTTP 401", async () => {
    const app = makeApp();

    // Unauthenticated access
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/csrf")).status).toBe(401);
    expect((await request(app).post("/api/auth/logout")).status).toBe(401);

    // Invalid input: missing password
    const badLogin = await request(app).post("/api/auth/login").send({ identifier: "owner" });
    expect(badLogin.status).toBe(400);
    expect(badLogin.body.error.code).toBe("VALIDATION_ERROR");

    // Invalid input: both totpCode and recoveryCode provided
    const bothFactors = await request(app).post("/api/auth/login").send({
      identifier: "owner",
      password: "Password123!",
      totpCode: "123456",
      recoveryCode: "AAAA-BBBB-CCCC",
    });
    expect(bothFactors.status).toBe(400);
    expect(bothFactors.body.error.code).toBe("VALIDATION_ERROR");

    // Invalid input: empty verify-2fa payload
    const empty2fa = await request(app).post("/api/auth/verify-2fa").send({});
    expect(empty2fa.status).toBe(400);
    expect(empty2fa.body.error.code).toBe("VALIDATION_ERROR");
  });
});

import crypto from "node:crypto";
import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  assertArgon2idSupported,
  buildClearRefreshCookieOptions,
  buildRefreshCookieOptions,
  evaluateCsrfOrigin,
  extractBearerToken,
  generateOpaqueRefreshToken,
  hashPassword,
  hashRefreshToken,
  isPlausibleRefreshToken,
  LoginRateLimiter,
  parseArgon2idHash,
  REFRESH_COOKIE_PATH,
  REFRESH_TOKEN_TTL_SECONDS,
  runDummyPasswordVerification,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
  type JwtConfig,
} from "../src/server/modules/auth/index.js";

const TEST_JWT_SECRET = "unit-test-super-secret-key-at-least-32-chars-long";
const TEST_USER_ID = "11111111-1111-4111-8111-111111111111";

/**
 * Fixed Known-Answer Test (KAT) PHC string for password="password",
 * salt="somesalt12345678", m=19456, t=2, p=1, tagLength=32 (Argon2id v1.3 / v=19).
 */
const FIXED_KAT_PHC =
  "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQxMjM0NTY3OA$DEwLbbIZGUtgBuB4gYok6r6hNvevYZoxkwMQ5/LXSaU";

function createJwtConfig(nowDate?: Date): JwtConfig {
  return {
    secret: TEST_JWT_SECRET,
    issuer: "personal-developer-portfolio",
    audience: "personal-developer-portfolio-api",
    ...(nowDate ? { now: () => nowDate } : {}),
  };
}

describe("Argon2id password hashing and verification", () => {
  it("matches official RFC 9106 Section 5.3 Argon2id v1.3 vector and verifies fixed KAT PHC string", async () => {
    await assertArgon2idSupported();

    const rfcOut = crypto.argon2Sync("argon2id", {
      message: Buffer.alloc(32, 1),
      nonce: Buffer.alloc(16, 2),
      secret: Buffer.alloc(8, 3),
      associatedData: Buffer.alloc(12, 4),
      parallelism: 4,
      tagLength: 32,
      memory: 32,
      passes: 3,
    });
    expect(rfcOut.toString("hex")).toBe(
      "0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659"
    );

    expect(await verifyPassword("password", FIXED_KAT_PHC)).toBe(true);
    expect(await verifyPassword("not-password", FIXED_KAT_PHC)).toBe(false);

    // Precomputed dummy verification works cleanly on cold start without throwing.
    await expect(runDummyPasswordVerification("any-input")).resolves.toBeUndefined();
  });

  it("hashes with standard PHC Argon2id v19 format, unique salts, and verifies correctly", async () => {
    const hash1 = await hashPassword("Correct-Horse-Battery-Staple-2026!");
    const hash2 = await hashPassword("Correct-Horse-Battery-Staple-2026!");

    expect(hash1).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
    expect(hash1).not.toBe(hash2);

    const parsed = parseArgon2idHash(hash1);
    expect(parsed).not.toBeNull();
    expect(parsed!.memoryKiB).toBe(19_456);
    expect(parsed!.passes).toBe(2);
    expect(parsed!.parallelism).toBe(1);
    expect(parsed!.salt.byteLength).toBe(16);
    expect(parsed!.hash.byteLength).toBe(32);

    expect(await verifyPassword("Correct-Horse-Battery-Staple-2026!", hash1)).toBe(true);
    expect(await verifyPassword("Wrong-Password-2026!", hash1)).toBe(false);
    expect(await verifyPassword("", hash1)).toBe(false);
  });

  it("rejects tampered, malformed, unsupported algorithm, and out-of-bounds hashes", async () => {
    const validHash = await hashPassword("StrongPassphrase!2026");
    const tampered = validHash.slice(0, -1) + (validHash.endsWith("A") ? "B" : "A");

    expect(await verifyPassword("StrongPassphrase!2026", tampered)).toBe(false);
    expect(await verifyPassword("StrongPassphrase!2026", "not-a-phc-hash")).toBe(false);
    expect(
      await verifyPassword(
        "StrongPassphrase!2026",
        validHash.replace("$argon2id$", "$argon2i$")
      )
    ).toBe(false);
    expect(
      await verifyPassword(
        "StrongPassphrase!2026",
        validHash.replace("m=19456", "m=99999999")
      )
    ).toBe(false);
    expect(await verifyPassword("x".repeat(2000), validHash)).toBe(false);
  });
});

describe("HS256 JWT signing and strict claim/algorithm validation", () => {
  it("signs and strictly verifies a 15-minute HS256 access token", async () => {
    const fixedNow = new Date("2026-12-27T20:00:00.000Z");
    const cfg = createJwtConfig(fixedNow);

    const { token, expiresInSeconds, jti } = await signAccessToken(
      { userId: TEST_USER_ID, roles: ["OWNER"] },
      cfg
    );

    expect(expiresInSeconds).toBe(ACCESS_TOKEN_TTL_SECONDS);
    expect(expiresInSeconds).toBe(900);

    const claims = await verifyAccessToken(token, cfg);
    expect(claims.sub).toBe(TEST_USER_ID);
    expect(claims.jti).toBe(jti);
    expect(claims.iss).toBe(cfg.issuer);
    expect(claims.aud).toBe(cfg.audience);
    expect(claims.roles).toEqual(["OWNER"]);
    expect(claims.exp - claims.iat).toBe(900);
  });

  it("rejects expired (including exact exp === now), malformed, wrong-secret, and non-HS256 tokens", async () => {
    const issuedAt = new Date("2026-12-27T20:00:00.000Z");
    const { token } = await signAccessToken(
      { userId: TEST_USER_ID, roles: ["OWNER"] },
      createJwtConfig(issuedAt)
    );

    // Exact exp boundary (900s) and past expiry (901s)
    await expect(
      verifyAccessToken(token, createJwtConfig(new Date(issuedAt.getTime() + 900 * 1000)))
    ).rejects.toThrow(/Invalid or expired/);
    await expect(
      verifyAccessToken(token, createJwtConfig(new Date(issuedAt.getTime() + 901 * 1000)))
    ).rejects.toThrow(/Invalid or expired/);

    // Short/invalid server secret throws infrastructure Error (NOT 401 AuthError)
    await expect(
      verifyAccessToken(token, { ...createJwtConfig(issuedAt), secret: "too-short" })
    ).rejects.toThrow(/JWT_ACCESS_SECRET/);

    // Malformed strings
    await expect(verifyAccessToken("", createJwtConfig(issuedAt))).rejects.toThrow();
    await expect(verifyAccessToken("abc.def", createJwtConfig(issuedAt))).rejects.toThrow();
    await expect(verifyAccessToken("a.b.c", createJwtConfig(issuedAt))).rejects.toThrow();

    // Wrong signing secret
    await expect(
      verifyAccessToken(token, {
        ...createJwtConfig(issuedAt),
        secret: "completely-different-secret-at-least-32-characters",
      })
    ).rejects.toThrow();

    // Wrong algorithm (HS384)
    const hs384Token = await new SignJWT({ roles: ["OWNER"] })
      .setProtectedHeader({ alg: "HS384", typ: "JWT" })
      .setIssuer("personal-developer-portfolio")
      .setAudience("personal-developer-portfolio-api")
      .setSubject(TEST_USER_ID)
      .setJti(crypto.randomUUID())
      .setIssuedAt(Math.floor(issuedAt.getTime() / 1000))
      .setExpirationTime(Math.floor(issuedAt.getTime() / 1000) + 900)
      .sign(new TextEncoder().encode(TEST_JWT_SECRET));
    await expect(verifyAccessToken(hs384Token, createJwtConfig(issuedAt))).rejects.toThrow();

    // Unsecured alg: none
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        iss: "personal-developer-portfolio",
        aud: "personal-developer-portfolio-api",
        sub: TEST_USER_ID,
        jti: crypto.randomUUID(),
        iat: Math.floor(issuedAt.getTime() / 1000),
        exp: Math.floor(issuedAt.getTime() / 1000) + 900,
        roles: ["OWNER"],
      })
    ).toString("base64url");
    await expect(
      verifyAccessToken(`${header}.${payload}.`, createJwtConfig(issuedAt))
    ).rejects.toThrow();
  });

  it("rejects invalid issuer, audience, array aud, duplicate/forged roles, future iat, missing jti, or excessive TTL", async () => {
    const fixedNow = new Date("2026-12-27T20:00:00.000Z");
    const nowSec = Math.floor(fixedNow.getTime() / 1000);
    const key = new TextEncoder().encode(TEST_JWT_SECRET);

    const signRaw = (claims: Record<string, unknown>, opts?: { iat?: number; exp?: number; iss?: string; aud?: string | string[]; jti?: string }) => {
      const builder = new SignJWT(claims)
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuer(opts?.iss ?? "personal-developer-portfolio")
        .setAudience(opts?.aud ?? "personal-developer-portfolio-api")
        .setSubject(TEST_USER_ID)
        .setIssuedAt(opts?.iat ?? nowSec)
        .setExpirationTime(opts?.exp ?? nowSec + 900);
      if (opts?.jti !== "") {
        builder.setJti(opts?.jti ?? crypto.randomUUID());
      }
      return builder.sign(key);
    };

    await expect(verifyAccessToken(await signRaw({ roles: ["OWNER"] }, { iss: "wrong" }), createJwtConfig(fixedNow))).rejects.toThrow();
    await expect(verifyAccessToken(await signRaw({ roles: ["OWNER"] }, { aud: "wrong" }), createJwtConfig(fixedNow))).rejects.toThrow();
    await expect(verifyAccessToken(await signRaw({ roles: ["OWNER"] }, { aud: ["personal-developer-portfolio-api", "extra"] }), createJwtConfig(fixedNow))).rejects.toThrow();
    await expect(verifyAccessToken(await signRaw({ roles: ["SUPERADMIN"] }), createJwtConfig(fixedNow))).rejects.toThrow();
    await expect(verifyAccessToken(await signRaw({ roles: ["OWNER", "OWNER"] }), createJwtConfig(fixedNow))).rejects.toThrow();
    await expect(verifyAccessToken(await signRaw({ roles: ["OWNER"] }, { jti: "" }), createJwtConfig(fixedNow))).rejects.toThrow();
    await expect(verifyAccessToken(await signRaw({ roles: ["OWNER"] }, { iat: nowSec + 60, exp: nowSec + 960 }), createJwtConfig(fixedNow))).rejects.toThrow();
    await expect(verifyAccessToken(await signRaw({ roles: ["OWNER"] }, { exp: nowSec + 3600 }), createJwtConfig(fixedNow))).rejects.toThrow();

    expect(extractBearerToken("Bearer token.abc.xyz")).toBe("token.abc.xyz");
    expect(() => extractBearerToken(undefined)).toThrow();
    expect(() => extractBearerToken("Basic abc")).toThrow();
    expect(() => extractBearerToken("Bearer ")).toThrow();
    expect(() => extractBearerToken("Bearer one two")).toThrow();
  });
});

describe("Opaque refresh tokens and cookie configuration", () => {
  it("generates unique 256-bit base64url tokens, hashes deterministically, and configures matching cookies", () => {
    const t1 = generateOpaqueRefreshToken();
    const t2 = generateOpaqueRefreshToken();

    expect(t1).not.toBe(t2);
    expect(isPlausibleRefreshToken(t1)).toBe(true);
    expect(isPlausibleRefreshToken("short")).toBe(false);
    expect(isPlausibleRefreshToken("has spaces inside token string value!!")).toBe(false);

    const h1 = hashRefreshToken(t1);
    expect(h1).toHaveLength(64);
    expect(h1).toBe(hashRefreshToken(t1));
    expect(h1).not.toBe(hashRefreshToken(t2));

    expect(buildRefreshCookieOptions(true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: REFRESH_COOKIE_PATH,
      maxAge: REFRESH_TOKEN_TTL_SECONDS,
    });
    expect(buildClearRefreshCookieOptions(true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: REFRESH_COOKIE_PATH,
    });
  });
});

describe("CSRF origin and Fetch Metadata validation", () => {
  const siteUrl = "https://portfolio.example.test";

  it("allows legitimate same-origin requests including RFC case and default-port normalization", () => {
    expect(
      evaluateCsrfOrigin(
        {
          origin: "https://portfolio.example.test",
          referer: "https://portfolio.example.test/admin",
          "sec-fetch-site": "same-origin",
          "sec-fetch-mode": "cors",
        },
        siteUrl
      ).allowed
    ).toBe(true);

    expect(
      evaluateCsrfOrigin(
        {
          origin: "HTTPS://PORTFOLIO.EXAMPLE.TEST:443",
          "sec-fetch-site": "same-origin",
          "sec-fetch-mode": "same-origin",
        },
        siteUrl
      ).allowed
    ).toBe(true);

    expect(
      evaluateCsrfOrigin(
        {
          referer: "https://portfolio.example.test/login",
          "sec-fetch-site": "same-origin",
        },
        siteUrl
      ).allowed
    ).toBe(true);
  });

  it("rejects cross-origin, trailing-slash Origin, credentialed Referer, duplicate rawHeaders, and disallowed Sec-Fetch-Mode", () => {
    expect(evaluateCsrfOrigin({}, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ "sec-fetch-site": "same-origin" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://evil.example.test", "sec-fetch-site": "cross-site" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test.evil.com" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test/" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "null" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ referer: "https://user:pass@portfolio.example.test/admin" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test", "sec-fetch-site": "same-site" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test", "sec-fetch-site": "cross-site" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test", "sec-fetch-mode": "navigate" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test", "sec-fetch-mode": "no-cors" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test", "sec-fetch-mode": "websocket" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test", "sec-fetch-mode": "cors, navigate" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "not-a-url" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ referer: "javascript:alert(1)" }, siteUrl).allowed).toBe(false);
    expect(evaluateCsrfOrigin({ origin: "https://portfolio.example.test", referer: "https://evil.example.test/csrf" }, siteUrl).allowed).toBe(false);

    // Duplicate Referer / Origin / Sec-Fetch-Mode detected via rawHeaders even when Node collapses headers
    expect(
      evaluateCsrfOrigin(
        { referer: "https://portfolio.example.test/ok" },
        siteUrl,
        ["Referer", "https://portfolio.example.test/ok", "Referer", "https://evil.example.test/bad"]
      ).allowed
    ).toBe(false);
    expect(
      evaluateCsrfOrigin(
        { origin: "https://portfolio.example.test", "sec-fetch-mode": "cors, navigate" },
        siteUrl,
        ["Origin", "https://portfolio.example.test", "Sec-Fetch-Mode", "cors", "Sec-Fetch-Mode", "navigate"]
      ).allowed
    ).toBe(false);
  });
});

describe("LoginRateLimiter (TOCTOU-safe, two-tier bounded memory, counter isolation)", () => {
  it("enforces account and IP limits, resets ONLY account on success (not aggregate IP), and expires cleanly", () => {
    let nowMs = 1_000_000;
    const limiter = new LoginRateLimiter({
      windowMs: 60_000,
      maxIpFailures: 5,
      maxAccountFailures: 3,
      maxEntries: 100,
      cleanupIntervalMs: 0,
      now: () => nowMs,
    });

    limiter.recordFailure("203.0.113.1", "Owner@Example.test");
    limiter.recordFailure("203.0.113.1", "owner@example.test");
    expect(limiter.check("203.0.113.1", "  OWNER@example.test ").allowed).toBe(true);

    // 3rd failure locks normalized account across IPs
    limiter.recordFailure("203.0.113.2", "owner@example.test");
    expect(limiter.check("203.0.113.99", "owner@example.test").allowed).toBe(false);
    expect(limiter.check("203.0.113.99", "other@example.test").allowed).toBe(true);

    // Exact expiration boundary resets lockout and prunes stale entries
    nowMs += 60_000;
    expect(limiter.check("203.0.113.99", "owner@example.test").allowed).toBe(true);
    limiter.pruneExpired();
    expect(limiter.getStats().accountEntries).toBe(0);
    expect(limiter.getStats().ipEntries).toBe(0);

    // Multi-account IP non-reset: 4 failures on IP against owner + 1 valid viewer login does NOT erase IP count
    for (let i = 0; i < 4; i++) {
      const a = limiter.acquireAttempt("198.51.100.7", `target-${i}@example.test`);
      expect(a.allowed).toBe(true);
      if (a.allowed) a.commitFailure();
    }
    const viewerAttempt = limiter.acquireAttempt("198.51.100.7", "viewer@example.test");
    expect(viewerAttempt.allowed).toBe(true);
    if (viewerAttempt.allowed) viewerAttempt.commitSuccess();

    // 5th failure from same IP hits maxIpFailures=5 immediately (not reset by viewer login!)
    const fifth = limiter.acquireAttempt("198.51.100.7", "target-5@example.test");
    expect(fifth.allowed).toBe(true);
    if (fifth.allowed) fifth.commitFailure();
    expect(limiter.check("198.51.100.7", "target-6@example.test").allowed).toBe(false);
  });

  it("blocks concurrent login bursts atomically via acquireAttempt() and supports abort() on 5xx", () => {
    const limiter = new LoginRateLimiter({
      windowMs: 60_000,
      maxIpFailures: 10,
      maxAccountFailures: 3,
      maxEntries: 50,
      maxConcurrentVerifications: 4,
      cleanupIntervalMs: 0,
      now: () => 1_000_000,
    });

    // 3 simultaneous in-flight attempts fill maxAccountFailures=3 before ANY finishes
    const a1 = limiter.acquireAttempt("10.0.0.1", "owner@example.test");
    const a2 = limiter.acquireAttempt("10.0.0.2", "owner@example.test");
    const a3 = limiter.acquireAttempt("10.0.0.3", "owner@example.test");
    const a4 = limiter.acquireAttempt("10.0.0.4", "owner@example.test");

    expect(a1.allowed).toBe(true);
    expect(a2.allowed).toBe(true);
    expect(a3.allowed).toBe(true);
    expect(a4.allowed).toBe(false);
    expect(limiter.getStats().globalInFlight).toBe(3);

    // Aborting on 5xx releases in-flight slot without penalizing failure count
    if (a1.allowed) a1.abort();
    if (a2.allowed) a2.commitFailure();
    if (a3.allowed) a3.commitFailure();
    expect(limiter.getStats().globalInFlight).toBe(0);
    expect(limiter.check("10.0.0.5", "owner@example.test").allowed).toBe(true);
  });

  it("prevents 1-hit fake-email floods from locking out legitimate OWNER while preserving victim multi-failure counters", () => {
    let nowMs = 2_000_000;
    const limiter = new LoginRateLimiter({
      windowMs: 60_000,
      maxIpFailures: 10,
      maxAccountFailures: 3,
      maxEntries: 5,
      cleanupIntervalMs: 0,
      now: () => nowMs,
    });

    // Victim accumulates 2 failures -> promoted to protected tier
    limiter.recordFailure("10.0.0.1", "victim@example.test");
    limiter.recordFailure("10.0.0.1", "victim@example.test");
    expect(limiter.getStats().protectedAccountEntries).toBe(1);

    // Attacker floods 50 distinct 1-hit fake emails from distinct IPs exceeding maxEntries=5
    for (let i = 0; i < 50; i++) {
      limiter.recordFailure(`10.0.1.${i}`, `flood-${i}@example.test`);
    }

    // Memory strictly bounded per tier (<= 2 * maxEntries total)
    expect(limiter.getStats().accountEntries).toBeLessThanOrEqual(10);
    expect(limiter.getStats().protectedAccountEntries).toBe(1);

    // Legitimate OWNER (0 prior failures) can STILL log in cleanly — ZERO global OWNER DoS!
    const ownerAttempt = limiter.acquireAttempt("10.9.9.9", "legitimate-owner@example.test");
    expect(ownerAttempt.allowed).toBe(true);
    if (ownerAttempt.allowed) ownerAttempt.commitSuccess();

    // Victim's protected failure counter was NEVER evicted or reset — 3rd failure locks victim!
    limiter.recordFailure("10.0.0.1", "victim@example.test");
    expect(limiter.check("10.0.0.1", "victim@example.test").allowed).toBe(false);

    // After window expires, all entries prune cleanly
    nowMs += 60_000;
    limiter.pruneExpired();
    expect(limiter.getStats().accountEntries).toBe(0);
    expect(limiter.getStats().ipEntries).toBe(0);
  });
});

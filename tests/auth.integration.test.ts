import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/server/app.js";
import { runBootstrapOwnerCli } from "../src/server/cli/bootstrap-owner.js";
import { parseEnv } from "../src/server/config/env.js";
import {
  closeDatabaseClient,
  createDatabaseClient,
  refreshTokenSessions,
  roles,
  runMigrations,
  userRoles,
  users,
  type DatabaseClient,
  type RoleName,
} from "../src/server/db/index.js";
import {
  bootstrapOwnerAccount,
  createRequireAuth,
  hashPassword,
  hashRefreshToken,
  LoginRateLimiter,
  OwnerAlreadyExistsError,
  REFRESH_COOKIE_NAME,
  requireRoles,
} from "../src/server/modules/auth/index.js";

const TEST_SITE_URL = "https://portfolio.example.test";
const TEST_JWT_SECRET = "integration-test-jwt-secret-key-at-least-32-characters";

function loadTestDatabaseUrl(): string {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error("TEST_DATABASE_URL must be configured for integration tests");
  }
  return url;
}

function extractRefreshCookiePair(setCookieHeader: string | string[] | undefined): {
  rawHeader: string;
  tokenValue: string;
} {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const matching = list.find((item) => item.startsWith(`${REFRESH_COOKIE_NAME}=`));
  if (!matching) {
    throw new Error(`Expected ${REFRESH_COOKIE_NAME} in Set-Cookie header`);
  }
  const valuePart = matching.split(";")[0] ?? "";
  const tokenValue = decodeURIComponent(valuePart.slice(`${REFRESH_COOKIE_NAME}=`.length));
  return { rawHeader: matching, tokenValue };
}

describe("Authentication, Sessions, CSRF, Rate Limiting & OWNER Bootstrap (PostgreSQL Integration)", () => {
  const testDbUrl = loadTestDatabaseUrl();
  let client: DatabaseClient;

  async function cleanAuthTables(): Promise<void> {
    await client.db.delete(refreshTokenSessions);
    await client.db.delete(userRoles);
    await client.db.delete(users);
  }

  async function createTestUserWithRole(
    email: string,
    password: string,
    roleName: RoleName,
    isActive = true
  ): Promise<{ id: string; email: string }> {
    const passwordHash = await hashPassword(password);
    const [created] = await client.db
      .insert(users)
      .values({
        email: email.trim().toLowerCase(),
        displayName: `Test ${roleName}`,
        passwordHash,
        isActive,
      })
      .returning({ id: users.id, email: users.email });

    await client.db.insert(userRoles).values({
      userId: created!.id,
      roleName,
    });

    return created!;
  }

  beforeAll(async () => {
    client = createDatabaseClient({ connectionString: testDbUrl, max: 8 });
    await runMigrations(client);
    await cleanAuthTables();
  });

  afterAll(async () => {
    if (client) {
      await cleanAuthTables();
      await closeDatabaseClient(client);
    }
  });

  it("seeds canonical 4 roles without creating any users and starts app cleanly without auto-creating OWNER", async () => {
    await cleanAuthTables();

    const roleRows = await client.db.select().from(roles);
    expect(roleRows.map((r) => r.name).sort()).toEqual(["ADMIN", "EDITOR", "OWNER", "VIEWER"]);

    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      DATABASE_URL: testDbUrl,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const app = await buildApp({ env, enableWeb: false, enableMedia: false, enableCms: false, dbClient: client });
    try {
      const healthRes = await app.inject({ method: "GET", url: "/api/health" });
      expect(healthRes.statusCode).toBe(200);
      expect(healthRes.json<{ database: string }>().database).toBe("connected");

      // Startup MUST NOT silently create an OWNER or any user account.
      const allUsers = await client.db.select().from(users);
      const allUserRoles = await client.db.select().from(userRoles);
      expect(allUsers).toHaveLength(0);
      expect(allUserRoles).toHaveLength(0);
    } finally {
      await app.close();
    }
  });

  it("enforces single-OWNER invariant at both DB constraint and concurrent bootstrap levels while allowing multiple non-OWNER roles", async () => {
    await cleanAuthTables();

    // Concurrent bootstrap race: 2 simultaneous calls -> exactly 1 succeeds, 1 throws OwnerAlreadyExistsError.
    const [r1, r2] = await Promise.allSettled([
      bootstrapOwnerAccount(client, {
        email: "owner-race-1@example.test",
        displayName: "Owner One",
        password: "Owner-Secret-Password-2026!",
      }),
      bootstrapOwnerAccount(client, {
        email: "owner-race-2@example.test",
        displayName: "Owner Two",
        password: "Owner-Secret-Password-2026!",
      }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(OwnerAlreadyExistsError);

    const ownerRows = await client.db
      .select()
      .from(userRoles)
      .where(eq(userRoles.roleName, "OWNER"));
    expect(ownerRows).toHaveLength(1);

    // Direct DB insert of a second OWNER is rejected by partial unique index `user_roles_single_owner_uidx`.
    const secondUser = await createTestUserWithRole(
      "admin-one@example.test",
      "Admin-Secret-Password-2026!",
      "ADMIN"
    );
    await expect(
      client.db.insert(userRoles).values({
        userId: secondUser.id,
        roleName: "OWNER",
      })
    ).rejects.toThrow();

    // Multiple ADMIN / EDITOR / VIEWER users can coexist cleanly.
    const anotherAdmin = await createTestUserWithRole(
      "admin-two@example.test",
      "Admin-Secret-Password-2026!",
      "ADMIN"
    );
    const editorUser = await createTestUserWithRole(
      "editor@example.test",
      "Editor-Secret-Password-2026!",
      "EDITOR"
    );
    const viewerUser = await createTestUserWithRole(
      "viewer@example.test",
      "Viewer-Secret-Password-2026!",
      "VIEWER"
    );
    expect([secondUser.id, anotherAdmin.id, editorUser.id, viewerUser.id]).toHaveLength(4);
  });

  it("validates CLI --bootstrap-owner safeguards (flag requirement, rejects CLI password arg, refuses duplicate OWNER, handles DB error)", async () => {
    await cleanAuthTables();

    const outLines: string[] = [];
    const errLines: string[] = [];
    const capture = {
      stdout: (m: string) => outLines.push(m),
      stderr: (m: string) => errLines.push(m),
    };

    // Missing explicit --bootstrap-owner flag
    expect(await runBootstrapOwnerCli([], capture)).toBe(1);
    expect(errLines.join("\n")).toContain("--bootstrap-owner");

    // Rejects --password and mistyped secret CLI flags without echoing values to stderr
    for (const secretArg of [
      "--password=ExposedPassword!123",
      "-pExposedSecret",
      "--pass=ExposedPass123",
      "--passwd=ExposedPasswd123",
    ]) {
      errLines.length = 0;
      expect(await runBootstrapOwnerCli(["--bootstrap-owner", secretArg], capture)).toBe(1);
      expect(errLines.join("\n")).not.toContain("Exposed");
    }

    // Rejects dangling --email without value
    errLines.length = 0;
    expect(await runBootstrapOwnerCli(["--bootstrap-owner", "--email"], capture)).toBe(1);
    expect(errLines.join("\n")).toContain("--email requires a value");

    // Password mismatch fails safely
    errLines.length = 0;
    expect(
      await runBootstrapOwnerCli(["--bootstrap-owner"], {
        ...capture,
        createDbClient: () => createDatabaseClient({ connectionString: testDbUrl, max: 2 }),
        collectCredentials: async () => ({
          email: "cli-owner@example.test",
          displayName: "CLI Owner",
          password: "Super-Secure-Owner-Pass-2026!",
          confirmPassword: "Different-Password-2026!",
        }),
      })
    ).toBe(1);
    expect(errLines.join("\n")).toContain("does not match");

    // Unreachable database fails safely without printing password
    errLines.length = 0;
    const unreachablePass = "Unreachable-Secret-Password-2026!";
    expect(
      await runBootstrapOwnerCli(["--bootstrap-owner"], {
        ...capture,
        createDbClient: () =>
          createDatabaseClient({
            connectionString: "postgresql://bad:bad@127.0.0.1:1/nonexistent",
            max: 1,
            connectionTimeoutMillis: 500,
          }),
        collectCredentials: async () => ({
          email: "cli-owner@example.test",
          displayName: "CLI Owner",
          password: unreachablePass,
          confirmPassword: unreachablePass,
        }),
      })
    ).toBe(1);
    expect(errLines.join("\n")).not.toContain(unreachablePass);

    // Valid first bootstrap succeeds and never prints the password
    outLines.length = 0;
    errLines.length = 0;
    const ownerPass = "Valid-CLI-Owner-Password-2026!";
    expect(
      await runBootstrapOwnerCli(["--bootstrap-owner"], {
        ...capture,
        createDbClient: () => createDatabaseClient({ connectionString: testDbUrl, max: 2 }),
        collectCredentials: async () => ({
          email: "CLI-Owner@Example.test",
          displayName: "CLI Owner",
          password: ownerPass,
          confirmPassword: ownerPass,
        }),
      })
    ).toBe(0);
    expect(outLines.join("\n")).toContain("cli-owner@example.test");
    expect(outLines.join("\n")).not.toContain(ownerPass);
    expect(errLines).toHaveLength(0);

    // Second invocation safely refuses to create another OWNER
    errLines.length = 0;
    expect(
      await runBootstrapOwnerCli(["--bootstrap-owner"], {
        ...capture,
        createDbClient: () => createDatabaseClient({ connectionString: testDbUrl, max: 2 }),
        collectCredentials: async () => ({
          email: "second-owner@example.test",
          displayName: "Second Owner",
          password: ownerPass,
          confirmPassword: ownerPass,
        }),
      })
    ).toBe(1);
    expect(errLines.join("\n")).toContain("already exists");
  });

  it("handles full login, /me, role guards, cookie-only refresh, rotation, reuse family revocation, concurrent refresh, CSRF, logout, and log redaction", async () => {
    await cleanAuthTables();

    const ownerPassword = "Owner-Strong-Passphrase-2026!";
    const owner = await bootstrapOwnerAccount(client, {
      email: "owner@example.test",
      displayName: "Portfolio Owner",
      password: ownerPassword,
    });
    const viewerPassword = "Viewer-Strong-Passphrase-2026!";
    await createTestUserWithRole("viewer@example.test", viewerPassword, "VIEWER");

    const logLines: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString("utf8"));
        callback();
      },
    });

    const rateLimiter = new LoginRateLimiter({
      windowMs: 60_000,
      maxIpFailures: 10,
      maxAccountFailures: 3,
      maxEntries: 50,
      cleanupIntervalMs: 0,
    });

    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      DATABASE_URL: testDbUrl,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const app = await buildApp({
      env,
      enableWeb: false,
      enableMedia: false, enableCms: false,
      dbClient: client,
      loginRateLimiter: rateLimiter,
      logStream,
    });

    // Register a test-only role-protected probe route to verify explicit `requireRoles(["OWNER"])`.
    const requireAuth = createRequireAuth({
      secret: TEST_JWT_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });
    app.get(
      "/api/test-owner-only",
      { preHandler: [requireAuth, requireRoles(["OWNER"])] },
      async (req) => ({ ok: true, ownerId: req.authUser!.id })
    );

    try {
      // 1. Invalid input rejected cleanly
      const badInput = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email: "not-an-email", password: "" },
      });
      expect(badInput.statusCode).toBe(400);

      // 2. Wrong password vs unknown email return identical 401 message (no enumeration)
      const wrongPass = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.1",
        payload: { email: "owner@example.test", password: "wrong-password" },
      });
      const unknownEmail = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.2",
        payload: { email: "nobody@example.test", password: "wrong-password" },
      });
      expect(wrongPass.statusCode).toBe(401);
      expect(unknownEmail.statusCode).toBe(401);
      expect(wrongPass.json()).toEqual(unknownEmail.json());

      // 3. Login rate limiting triggers 429 + Retry-After after 3 failures for same account
      await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.3",
        payload: { email: "nobody@example.test", password: "wrong" },
      });
      await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.4",
        payload: { email: "nobody@example.test", password: "wrong" },
      });
      const rateLimited = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.5",
        payload: { email: "nobody@example.test", password: "wrong" },
      });
      expect(rateLimited.statusCode).toBe(429);
      expect(Number(rateLimited.headers["retry-after"])).toBeGreaterThanOrEqual(1);

      // 4. Successful OWNER login sets HttpOnly cookie (never in JSON body) and returns 15-min JWT
      const loginRes = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.10",
        payload: { email: "OWNER@example.test", password: ownerPassword },
      });
      expect(loginRes.statusCode).toBe(200);
      expect(loginRes.headers["cache-control"]).toBe("no-store");
      expect(loginRes.headers["x-content-type-options"]).toBe("nosniff");
      expect(loginRes.headers["x-frame-options"]).toBe("SAMEORIGIN");

      const loginBody = loginRes.json<Record<string, unknown>>();
      expect(loginBody.tokenType).toBe("Bearer");
      expect(loginBody.expiresIn).toBe(900);
      expect(typeof loginBody.accessToken).toBe("string");
      expect("refreshToken" in loginBody).toBe(false);
      expect(loginBody.user).toEqual({
        id: owner.id,
        email: "owner@example.test",
        displayName: "Portfolio Owner",
        roles: ["OWNER"],
      });

      const cookie1 = extractRefreshCookiePair(loginRes.headers["set-cookie"]);
      expect(cookie1.rawHeader).toContain("HttpOnly");
      expect(cookie1.rawHeader).toContain("SameSite=Strict");
      expect(cookie1.rawHeader).toContain("Path=/api/auth");
      expect(cookie1.rawHeader).toContain("Max-Age=604800");

      // Verify DB stores ONLY SHA-256 hash of refresh token, never the raw value
      const [storedSession1] = await client.db
        .select()
        .from(refreshTokenSessions)
        .where(eq(refreshTokenSessions.tokenHash, hashRefreshToken(cookie1.tokenValue)));
      expect(storedSession1).toBeDefined();
      expect(storedSession1!.tokenHash).not.toBe(cookie1.tokenValue);
      expect(storedSession1!.status).toBe("active");

      // 5. GET /api/auth/me validates JWT and returns safe public identity only
      const meRes = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { authorization: `Bearer ${loginBody.accessToken as string}` },
      });
      expect(meRes.statusCode).toBe(200);
      const meBody = meRes.json<{ user: Record<string, unknown> }>();
      expect(meBody.user).toEqual({
        id: owner.id,
        email: "owner@example.test",
        displayName: "Portfolio Owner",
        roles: ["OWNER"],
      });
      expect("passwordHash" in meBody.user).toBe(false);

      // Missing/invalid JWT fails 401
      expect((await app.inject({ method: "GET", url: "/api/auth/me" })).statusCode).toBe(401);

      // 6. Role validation: OWNER passes OWNER-only route; VIEWER gets 403
      const ownerRouteRes = await app.inject({
        method: "GET",
        url: "/api/test-owner-only",
        headers: { authorization: `Bearer ${loginBody.accessToken as string}` },
      });
      expect(ownerRouteRes.statusCode).toBe(200);

      const viewerLogin = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.11",
        payload: { email: "viewer@example.test", password: viewerPassword },
      });
      const viewerToken = viewerLogin.json<{ accessToken: string }>().accessToken;
      const viewerRouteRes = await app.inject({
        method: "GET",
        url: "/api/test-owner-only",
        headers: {
          authorization: `Bearer ${viewerToken}`,
          "x-roles": "OWNER", // client-supplied role header must be ignored
        },
      });
      expect(viewerRouteRes.statusCode).toBe(403);

      // 7. CSRF protection on /api/auth/refresh and /api/auth/logout
      const csrfMissing = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: { cookie: `${REFRESH_COOKIE_NAME}=${cookie1.tokenValue}` },
      });
      expect(csrfMissing.statusCode).toBe(403);

      const csrfCrossOrigin = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          origin: "https://evil.example.test",
          "sec-fetch-site": "cross-site",
          cookie: `${REFRESH_COOKIE_NAME}=${cookie1.tokenValue}`,
        },
      });
      expect(csrfCrossOrigin.statusCode).toBe(403);

      const csrfLogoutCross = await app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers: {
          origin: "https://evil.example.test",
          cookie: `${REFRESH_COOKIE_NAME}=${cookie1.tokenValue}`,
        },
      });
      expect(csrfLogoutCross.statusCode).toBe(403);

      // 8. Cookie-only refresh/logout rejects body, query, and Authorization-only token delivery
      const sameOriginHeaders = {
        origin: TEST_SITE_URL,
        "sec-fetch-site": "same-origin",
      };

      const bodyTokenAttempt = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: sameOriginHeaders,
        payload: { refreshToken: cookie1.tokenValue },
      });
      expect(bodyTokenAttempt.statusCode).toBe(400);

      const logoutBodyTokenAttempt = await app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers: sameOriginHeaders,
        payload: { refresh_token: cookie1.tokenValue },
      });
      expect(logoutBodyTokenAttempt.statusCode).toBe(400);

      const queryTokenAttempt = await app.inject({
        method: "POST",
        url: `/api/auth/refresh?refreshToken=${encodeURIComponent(cookie1.tokenValue)}`,
        headers: sameOriginHeaders,
      });
      expect(queryTokenAttempt.statusCode).toBe(400);

      const authHeaderOnlyRefresh = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          authorization: `Bearer ${cookie1.tokenValue}`,
        },
      });
      expect(authHeaderOnlyRefresh.statusCode).toBe(401);

      // 9. Legitimate refresh rotates token and issues new JWT + cookie
      const refreshRes = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${cookie1.tokenValue}`,
        },
      });
      expect(refreshRes.statusCode).toBe(200);
      const refreshBody = refreshRes.json<Record<string, unknown>>();
      expect(typeof refreshBody.accessToken).toBe("string");
      expect("refreshToken" in refreshBody).toBe(false);

      const cookie2 = extractRefreshCookiePair(refreshRes.headers["set-cookie"]);
      expect(cookie2.tokenValue).not.toBe(cookie1.tokenValue);

      // 10. Reuse of already-rotated token (cookie1) detects reuse and revokes ENTIRE family (including cookie2!)
      const reuseRes = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${cookie1.tokenValue}`,
        },
      });
      expect(reuseRes.statusCode).toBe(401);

      // Subsequent use of cookie2 must now ALSO fail because the entire family was revoked!
      const descendantAfterReuse = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${cookie2.tokenValue}`,
        },
      });
      expect(descendantAfterReuse.statusCode).toBe(401);

      const familyRows = await client.db
        .select()
        .from(refreshTokenSessions)
        .where(eq(refreshTokenSessions.familyId, storedSession1!.familyId));
      expect(familyRows.length).toBe(2);
      expect(familyRows.every((row) => row.status === "revoked")).toBe(true);

      // 11. Concurrent refresh race: 2 simultaneous refreshes with same active cookie MUST NOT yield 2 valid descendants!
      const freshLogin = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.20",
        payload: { email: "owner@example.test", password: ownerPassword },
      });
      expect(freshLogin.statusCode).toBe(200);
      const raceCookie = extractRefreshCookiePair(freshLogin.headers["set-cookie"]);
      const [raceSession] = await client.db
        .select()
        .from(refreshTokenSessions)
        .where(eq(refreshTokenSessions.tokenHash, hashRefreshToken(raceCookie.tokenValue)));

      const [c1, c2] = await Promise.all([
        app.inject({
          method: "POST",
          url: "/api/auth/refresh",
          headers: {
            ...sameOriginHeaders,
            cookie: `${REFRESH_COOKIE_NAME}=${raceCookie.tokenValue}`,
          },
        }),
        app.inject({
          method: "POST",
          url: "/api/auth/refresh",
          headers: {
            ...sameOriginHeaders,
            cookie: `${REFRESH_COOKIE_NAME}=${raceCookie.tokenValue}`,
          },
        }),
      ]);

      const statuses = [c1.statusCode, c2.statusCode].sort();
      expect(statuses).toEqual([200, 401]);

      // Because the concurrent duplicate hit the already-rotated row, entire race family is revoked (0 active tokens!).
      const raceFamilyRows = await client.db
        .select()
        .from(refreshTokenSessions)
        .where(eq(refreshTokenSessions.familyId, raceSession!.familyId));
      expect(raceFamilyRows.filter((r) => r.status === "active")).toHaveLength(0);
      expect(raceFamilyRows.every((r) => r.status === "revoked")).toBe(true);

      // 12. Logout revokes session family, clears cookie with matching attributes, and stays safe when already invalid
      const logoutLogin = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "198.51.100.30",
        payload: { email: "owner@example.test", password: ownerPassword },
      });
      const logoutCookie = extractRefreshCookiePair(logoutLogin.headers["set-cookie"]);

      const logoutRes = await app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${logoutCookie.tokenValue}`,
        },
      });
      expect(logoutRes.statusCode).toBe(200);
      expect(logoutRes.json()).toEqual({ status: "logged_out" });
      const cleared = extractRefreshCookiePair(logoutRes.headers["set-cookie"]);
      expect(cleared.tokenValue).toBe("");
      expect(cleared.rawHeader).toContain("HttpOnly");
      expect(cleared.rawHeader).toContain("SameSite=Strict");
      expect(cleared.rawHeader).toContain("Path=/api/auth");

      // Refresh after logout fails 401
      const refreshAfterLogout = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${logoutCookie.tokenValue}`,
        },
      });
      expect(refreshAfterLogout.statusCode).toBe(401);

      // Repeating logout with already-revoked or missing cookie returns safe 200
      const logoutAgain = await app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers: sameOriginHeaders,
      });
      expect(logoutAgain.statusCode).toBe(200);

      // 13. Verify production cookie Secure flag is enabled when NODE_ENV=production
      const prodEnv = parseEnv({
        NODE_ENV: "production",
        PUBLIC_SITE_URL: TEST_SITE_URL,
        DATABASE_URL: testDbUrl,
        JWT_ACCESS_SECRET: "production-only-random-secret-key-at-least-32-chars",
        LOG_TO_FILE: "false",
        LOG_TO_STDOUT: "false",
      });
      const prodApp = await buildApp({
        env: prodEnv,
        enableWeb: false,
        enableMedia: false, enableCms: false,
        dbClient: client,
        loginRateLimiter: new LoginRateLimiter({
          windowMs: 60_000,
          maxIpFailures: 10,
          maxAccountFailures: 5,
          maxEntries: 50,
          cleanupIntervalMs: 0,
        }),
      });
      try {
        const prodLogin = await prodApp.inject({
          method: "POST",
          url: "/api/auth/login",
          payload: { email: "owner@example.test", password: ownerPassword },
        });
        expect(prodLogin.statusCode).toBe(200);
        const prodCookie = extractRefreshCookiePair(prodLogin.headers["set-cookie"]);
        expect(prodCookie.rawHeader).toContain("Secure");
        expect(prodCookie.rawHeader).toContain("HttpOnly");
        expect(prodCookie.rawHeader).toContain("SameSite=Strict");
        expect(prodCookie.rawHeader).toContain("Path=/api/auth");
      } finally {
        await prodApp.close();
      }

      // 14. Verify sensitive auth data (passwords, JWTs, refresh cookies) never appeared in logs
      const allLogs = logLines.join("\n");
      expect(allLogs).not.toContain(ownerPassword);
      expect(allLogs).not.toContain(viewerPassword);
      expect(allLogs).not.toContain(cookie1.tokenValue);
      expect(allLogs).not.toContain(cookie2.tokenValue);
      expect(allLogs).not.toContain(loginBody.accessToken as string);

      // Cleanup check helper sanity
      const userCount = await client.db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.email, ["owner@example.test", "viewer@example.test"]));
      expect(userCount).toHaveLength(2);
    } finally {
      await app.close();
      rateLimiter.dispose();
    }
  });

  it("rejects expired refresh tokens, deactivated users, and stale JWT role claims immediately", async () => {
    await cleanAuthTables();

    const adminPassword = "Admin-Edge-Case-Password-2026!";
    const adminUser = await createTestUserWithRole("admin-edge@example.test", adminPassword, "ADMIN");

    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      DATABASE_URL: testDbUrl,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const app = await buildApp({
      env,
      enableWeb: false,
      enableMedia: false, enableCms: false,
      dbClient: client,
      loginRateLimiter: new LoginRateLimiter({
        windowMs: 60_000,
        maxIpFailures: 20,
        maxAccountFailures: 20,
        maxEntries: 50,
        cleanupIntervalMs: 0,
      }),
    });

    const sameOriginHeaders = {
      origin: TEST_SITE_URL,
      "sec-fetch-site": "same-origin",
    };

    try {
      // Login and obtain active JWT + refresh cookie
      const loginRes = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email: "admin-edge@example.test", password: adminPassword },
      });
      expect(loginRes.statusCode).toBe(200);
      const accessToken = loginRes.json<{ accessToken: string }>().accessToken;
      const cookie = extractRefreshCookiePair(loginRes.headers["set-cookie"]);

      // 1. Expired refresh session in PostgreSQL is rejected and marked revoked
      const pastCreated = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      const pastExpired = new Date(Date.now() - 60 * 1000);
      await client.db
        .update(refreshTokenSessions)
        .set({ createdAt: pastCreated, expiresAt: pastExpired })
        .where(eq(refreshTokenSessions.tokenHash, hashRefreshToken(cookie.tokenValue)));

      const expiredRefresh = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${cookie.tokenValue}`,
        },
      });
      expect(expiredRefresh.statusCode).toBe(401);

      const [expiredRow] = await client.db
        .select()
        .from(refreshTokenSessions)
        .where(eq(refreshTokenSessions.tokenHash, hashRefreshToken(cookie.tokenValue)));
      expect(expiredRow!.status).toBe("revoked");
      expect(expiredRow!.revocationReason).toBe("expired");

      // 2. Role removal invalidates existing JWT immediately on /api/auth/me
      const login2 = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email: "admin-edge@example.test", password: adminPassword },
      });
      const token2 = login2.json<{ accessToken: string }>().accessToken;
      const cookie2 = extractRefreshCookiePair(login2.headers["set-cookie"]);

      await client.db.delete(userRoles).where(eq(userRoles.userId, adminUser.id));
      await client.db.insert(userRoles).values({ userId: adminUser.id, roleName: "VIEWER" });

      const staleRoleMe = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { authorization: `Bearer ${token2}` },
      });
      expect(staleRoleMe.statusCode).toBe(401);

      // 3. Deactivating the user blocks login, /me, and revokes active refresh family
      await client.db
        .update(users)
        .set({ isActive: false })
        .where(eq(users.id, adminUser.id));

      const inactiveLogin = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email: "admin-edge@example.test", password: adminPassword },
      });
      expect(inactiveLogin.statusCode).toBe(401);

      const inactiveMe = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { authorization: `Bearer ${accessToken}` },
      });
      expect(inactiveMe.statusCode).toBe(401);

      const inactiveRefresh = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${cookie2.tokenValue}`,
        },
      });
      expect(inactiveRefresh.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it("resists X-Forwarded-For spoofing under TRUST_PROXY=loopback, blocks concurrent login bursts, isolates fake-email floods, and handles refresh+logout races without false reuse alerts", async () => {
    await cleanAuthTables();

    const ownerPassword = "Owner-Hardened-Passphrase-2026!";
    await bootstrapOwnerAccount(client, {
      email: "hardened-owner@example.test",
      displayName: "Hardened Owner",
      password: ownerPassword,
    });

    const logLines: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString("utf8"));
        callback();
      },
    });

    const rateLimiter = new LoginRateLimiter({
      windowMs: 60_000,
      maxIpFailures: 4,
      maxAccountFailures: 3,
      maxEntries: 5,
      maxConcurrentVerifications: 4,
      cleanupIntervalMs: 0,
    });

    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      TRUST_PROXY: "loopback",
      DATABASE_URL: testDbUrl,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const app = await buildApp({
      env,
      enableWeb: false,
      enableMedia: false, enableCms: false,
      dbClient: client,
      loginRateLimiter: rateLimiter,
      logStream,
    });

    const sameOriginHeaders = {
      origin: TEST_SITE_URL,
      "sec-fetch-site": "same-origin",
    };

    try {
      // 1. TRUST_PROXY=loopback blocks attacker-injected leftmost X-Forwarded-For IP spoofing.
      for (let i = 0; i < 4; i++) {
        const res = await app.inject({
          method: "POST",
          url: "/api/auth/login",
          remoteAddress: "127.0.0.1",
          headers: { "x-forwarded-for": `203.0.113.${i + 1}, 198.51.100.77` },
          payload: { email: `spoof-${i}@example.test`, password: "wrong-password" },
        });
        expect(res.statusCode).toBe(401);
      }
      // 5th attempt with a brand new spoofed leftmost IP still resolves to 198.51.100.77 -> 429!
      const spoofBlocked = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "127.0.0.1",
        headers: { "x-forwarded-for": "203.0.113.250, 198.51.100.77" },
        payload: { email: "spoof-5@example.test", password: "wrong-password" },
      });
      expect(spoofBlocked.statusCode).toBe(429);

      // 2. Concurrent login burst TOCTOU protection: 10 simultaneous wrong logins -> at most 3 reach 401, rest 429!
      const burstResults = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          app.inject({
            method: "POST",
            url: "/api/auth/login",
            remoteAddress: "127.0.0.1",
            headers: { "x-forwarded-for": `198.51.101.${idx + 1}` },
            payload: { email: "burst-target@example.test", password: "wrong-password" },
          })
        )
      );
      const unauthorizedCount = burstResults.filter((r) => r.statusCode === 401).length;
      const throttledCount = burstResults.filter((r) => r.statusCode === 429).length;
      expect(unauthorizedCount).toBeLessThanOrEqual(3);
      expect(throttledCount).toBeGreaterThanOrEqual(7);

      // 3. Fake-email flood (> maxEntries=5) does NOT lock out the legitimate OWNER from a clean IP!
      for (let i = 0; i < 12; i++) {
        await app.inject({
          method: "POST",
          url: "/api/auth/login",
          remoteAddress: "127.0.0.1",
          headers: { "x-forwarded-for": `198.51.102.${i + 1}` },
          payload: { email: `flood-fake-${i}@example.test`, password: "wrong-password" },
        });
      }
      const ownerLogin = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "127.0.0.1",
        headers: { "x-forwarded-for": "198.51.109.1" },
        payload: { email: "hardened-owner@example.test", password: ownerPassword },
      });
      expect(ownerLogin.statusCode).toBe(200);

      // 4. Retrying refresh after normal logout returns 401 WITHOUT emitting false reuse_detected alerts.
      const logoutCookie = extractRefreshCookiePair(ownerLogin.headers["set-cookie"]);
      const logoutRes = await app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${logoutCookie.tokenValue}`,
        },
      });
      expect(logoutRes.statusCode).toBe(200);

      logLines.length = 0;
      const retryAfterLogout = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        headers: {
          ...sameOriginHeaders,
          cookie: `${REFRESH_COOKIE_NAME}=${logoutCookie.tokenValue}`,
        },
      });
      expect(retryAfterLogout.statusCode).toBe(401);
      expect(logLines.join("\n")).not.toContain("refresh_token_reuse_detected");

      // 5. Concurrent refresh + logout race with same active cookie leaves 0 active tokens in family.
      const raceLogin = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        remoteAddress: "127.0.0.1",
        headers: { "x-forwarded-for": "198.51.109.2" },
        payload: { email: "hardened-owner@example.test", password: ownerPassword },
      });
      expect(raceLogin.statusCode).toBe(200);
      const raceCookie = extractRefreshCookiePair(raceLogin.headers["set-cookie"]);
      const [raceSession] = await client.db
        .select()
        .from(refreshTokenSessions)
        .where(eq(refreshTokenSessions.tokenHash, hashRefreshToken(raceCookie.tokenValue)));

      await Promise.all([
        app.inject({
          method: "POST",
          url: "/api/auth/refresh",
          headers: {
            ...sameOriginHeaders,
            cookie: `${REFRESH_COOKIE_NAME}=${raceCookie.tokenValue}`,
          },
        }),
        app.inject({
          method: "POST",
          url: "/api/auth/logout",
          headers: {
            ...sameOriginHeaders,
            cookie: `${REFRESH_COOKIE_NAME}=${raceCookie.tokenValue}`,
          },
        }),
      ]);

      const remainingActive = await client.db
        .select()
        .from(refreshTokenSessions)
        .where(eq(refreshTokenSessions.familyId, raceSession!.familyId));
      expect(remainingActive.filter((r) => r.status === "active")).toHaveLength(0);
    } finally {
      await app.close();
      rateLimiter.dispose();
    }
  });
});

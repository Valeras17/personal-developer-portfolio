/* global process, console, fetch, setTimeout, URL */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { createDb, runMigrations } from "../../apps/api/dist/db/index.js";
import {
  bootstrapOwner,
  PasswordService,
  RecoveryCodesService,
  SecretCipherService,
  TotpService,
} from "../../apps/api/dist/modules/auth/index.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, "../..");

const PROXY_PORT = 3100;
const API_PORT = 4100;
const WEB_PORT = 3101;
const PUBLIC_ORIGIN = `http://127.0.0.1:${PROXY_PORT}`;

const DEFAULT_E2E_DB_URL =
  "postgresql://portfolio_dev_user:change_me_local_dev_password@127.0.0.1:5435/portfolio_test";
const E2E_DB_URL = (process.env.E2E_DATABASE_URL?.trim() || DEFAULT_E2E_DB_URL).trim();

const E2E_MEDIA_DIR = path.join(repoRoot, ".local-data", "e2e-media");
const E2E_RUNTIME_DIR = path.join(repoRoot, ".local-data", "e2e-runtime");
const E2E_CONTEXT_PATH = path.join(E2E_RUNTIME_DIR, "context.json");

function assertSafeTestDatabase(connectionString) {
  const parsed = new URL(connectionString);
  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (dbName !== "portfolio_test") {
    throw new Error(
      `Refusing to run E2E stack against non-test database '${dbName}'. Expected 'portfolio_test'.`,
    );
  }
}

async function waitForHttpOk(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { method: "GET" });
      if (response.status >= 200 && response.status < 400) {
        return;
      }
      lastError = new Error(`Unexpected status ${response.status} from ${url}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(
    `Timed out waiting for ${url}: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

function startProxy(apiPort, webPort, listenPort) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = req.url ?? "/";
      const isApiOrMedia =
        reqUrl === "/api" ||
        reqUrl.startsWith("/api/") ||
        reqUrl.startsWith("/api?") ||
        reqUrl === "/media" ||
        reqUrl.startsWith("/media/") ||
        reqUrl.startsWith("/media?");
      const targetPort = isApiOrMedia ? apiPort : webPort;

      const forwardHeaders = { ...req.headers };
      if (!forwardHeaders["x-forwarded-host"] && req.headers.host) {
        forwardHeaders["x-forwarded-host"] = req.headers.host;
      }
      if (!forwardHeaders["x-forwarded-proto"]) {
        forwardHeaders["x-forwarded-proto"] = "http";
      }

      const upstreamReq = http.request(
        {
          hostname: "127.0.0.1",
          port: targetPort,
          path: reqUrl,
          method: req.method,
          headers: forwardHeaders,
        },
        (upstreamRes) => {
          res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
          upstreamRes.pipe(res);
        },
      );

      upstreamReq.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(502, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: { code: "BAD_GATEWAY", message: "E2E upstream unavailable." },
            }),
          );
        } else {
          res.destroy();
        }
      });

      req.on("aborted", () => {
        upstreamReq.destroy();
      });
      req.pipe(upstreamReq);
    });

    server.on("error", reject);
    server.listen(listenPort, "127.0.0.1", () => resolve(server));
  });
}

function copyDirIfPresent(src, dst) {
  if (!fs.existsSync(src)) {
    throw new Error(`Required Next.js build directory missing: ${src}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true });
}

async function main() {
  assertSafeTestDatabase(E2E_DB_URL);

  const apiEntry = path.join(repoRoot, "apps", "api", "dist", "server.js");
  const webStandaloneRoot = path.join(
    repoRoot,
    "apps",
    "web",
    ".next",
    "standalone",
    "apps",
    "web",
  );
  const webEntry = path.join(webStandaloneRoot, "server.js");

  if (!fs.existsSync(apiEntry)) {
    throw new Error(`Missing compiled API server: ${apiEntry}. Run 'npm run build' first.`);
  }
  if (!fs.existsSync(webEntry)) {
    throw new Error(`Missing Next.js standalone server: ${webEntry}. Run 'npm run build' first.`);
  }

  // Ensure Next.js standalone has static assets and public directory copied
  copyDirIfPresent(
    path.join(repoRoot, "apps", "web", ".next", "static"),
    path.join(webStandaloneRoot, ".next", "static"),
  );
  if (fs.existsSync(path.join(repoRoot, "apps", "web", "public"))) {
    copyDirIfPresent(
      path.join(repoRoot, "apps", "web", "public"),
      path.join(webStandaloneRoot, "public"),
    );
  }

  // Reset isolated E2E media and runtime directories
  fs.rmSync(E2E_MEDIA_DIR, { recursive: true, force: true });
  fs.rmSync(E2E_RUNTIME_DIR, { recursive: true, force: true });
  fs.mkdirSync(E2E_MEDIA_DIR, { recursive: true });
  fs.mkdirSync(E2E_RUNTIME_DIR, { recursive: true });

  // Generate ephemeral test-only secrets (never committed or reused outside this E2E run)
  const sessionSecret = crypto.randomBytes(32).toString("hex");
  const csrfSecret = crypto.randomBytes(32).toString("hex");
  const totpEncryptionKey = crypto.randomBytes(32).toString("hex");
  const ownerPassword = `E2e!Owner#${crypto.randomBytes(6).toString("hex")}A1`;
  const ownerUsername = "e2e_owner";
  const ownerEmail = "e2e-owner@portfolio.test";

  // Reset dedicated portfolio_test schema, migrate, and bootstrap test Owner
  const dbHandle = createDb(E2E_DB_URL);
  let manualTotpSecret = "";
  let recoveryCodes = [];

  try {
    await dbHandle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await dbHandle.db.execute(sql`CREATE SCHEMA public`);
    await dbHandle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await runMigrations(dbHandle.db);

    const passwordService = new PasswordService();
    const cipherService = new SecretCipherService(totpEncryptionKey);
    const totpService = new TotpService(cipherService, { issuer: "E2E Portfolio" });
    const recoveryCodesService = new RecoveryCodesService(totpEncryptionKey);

    const owner = await bootstrapOwner(
      dbHandle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: ownerUsername,
        email: ownerEmail,
        password: ownerPassword,
      },
    );
    manualTotpSecret = owner.manualTotpSecret;
    recoveryCodes = owner.recoveryCodes;
  } finally {
    await dbHandle.close();
  }

  fs.writeFileSync(
    E2E_CONTEXT_PATH,
    JSON.stringify(
      {
        username: ownerUsername,
        email: ownerEmail,
        password: ownerPassword,
        manualTotpSecret,
        recoveryCodes,
        mediaDir: E2E_MEDIA_DIR,
        baseUrl: PUBLIC_ORIGIN,
      },
      null,
      2,
    ),
    "utf8",
  );

  const children = [];
  let proxyServer = null;
  let shuttingDown = false;

  const cleanup = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (proxyServer) {
      proxyServer.close();
    }
    for (const child of children) {
      if (!child.killed) {
        try {
          child.kill("SIGTERM");
        } catch {
          // Ignore teardown errors.
        }
      }
    }
  };

  process.on("SIGINT", () => {
    cleanup();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    cleanup();
    process.exit(0);
  });
  process.on("exit", cleanup);

  const apiProcess = spawn(process.execPath, [apiEntry], {
    cwd: path.join(repoRoot, "apps", "api"),
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "development",
      API_HOST: "127.0.0.1",
      API_PORT: String(API_PORT),
      HOST: "127.0.0.1",
      PORT: String(API_PORT),
      TRUST_PROXY_HOPS: "0",
      DATABASE_URL: E2E_DB_URL,
      SESSION_SECRET: sessionSecret,
      CSRF_SECRET: csrfSecret,
      TOTP_ENCRYPTION_KEY: totpEncryptionKey,
      TOTP_ISSUER: "E2E Portfolio",
      COOKIE_SECURE: "false",
      COOKIE_SAMESITE: "lax",
      PUBLIC_SITE_URL: PUBLIC_ORIGIN,
      ALLOWED_ORIGINS: PUBLIC_ORIGIN,
      MEDIA_STORAGE_DIR: E2E_MEDIA_DIR,
      MONGODB_URI: "",
      RATE_LIMIT_LOGIN_MAX: "200",
      RATE_LIMIT_2FA_MAX: "200",
      RATE_LIMIT_AUTH_SESSION_MAX: "500",
      RATE_LIMIT_CONTACT_MAX: "50",
    },
  });
  children.push(apiProcess);

  await waitForHttpOk(`http://127.0.0.1:${API_PORT}/api/health`);

  const webProcess = spawn(process.execPath, [webEntry], {
    cwd: webStandaloneRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(WEB_PORT),
      INTERNAL_API_URL: `http://127.0.0.1:${API_PORT}`,
      PUBLIC_SITE_URL: PUBLIC_ORIGIN,
      PUBLIC_SITE_URL_FILE: "",
    },
  });
  children.push(webProcess);

  await waitForHttpOk(`http://127.0.0.1:${WEB_PORT}/`);

  proxyServer = await startProxy(API_PORT, WEB_PORT, PROXY_PORT);
  console.log(`[e2e-stack] ready at ${PUBLIC_ORIGIN} (api:${API_PORT}, web:${WEB_PORT})`);
}

main().catch((error) => {
  console.error("[e2e-stack] failed to start:", error);
  process.exit(1);
});

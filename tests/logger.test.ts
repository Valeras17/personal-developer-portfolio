import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/server/config/env.js";
import {
  createLoggerOptions,
  sanitizeErrorForLogging,
  sanitizeErrorMessage,
  sanitizeUrlForLogging,
} from "../src/server/logging/logger.js";

describe("logger", () => {
  it("redacts passwords, tokens, secrets, and auth headers before output", () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString("utf8"));
        callback();
      },
    });

    const env = parseEnv({
      NODE_ENV: "test",
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const opts = createLoggerOptions({ env, stream: sink });
    const logger = pino(opts, sink);

    logger.info(
      {
        password: "super-secret-password",
        passwordHash: "$argon2id$v=19$m=19456,t=2,p=1$secretSalt$secretDigest",
        token: "jwt-secret-token",
        tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        jwtAccessSecret: "jwt-signing-secret-must-be-redacted",
        connectionString: "postgresql://user:db-secret-pass@127.0.0.1:5432/db",
        storageKey: "project-assets/123e4567-e89b-12d3-a456-426614174000.png",
        storagePath: "/data/data/com.termux/files/home/private-media/secret.pdf",
        filePath: "/private/media/file.pdf",
        tempPath: "/private/media/tmp/part.part",
        nested: { apiKey: "api-key-123", secret: "top-secret", databaseUrl: "postgresql://u:nested-pass@127.0.0.1:5432/db", storagePath: "/nested/private/media" },
        req: {
          headers: {
            authorization: "Bearer secret-bearer",
            cookie: "session=secret-cookie",
          },
        },
      },
      "auth attempt"
    );

    const output = lines.join("");
    expect(output).not.toContain("super-secret-password");
    expect(output).not.toContain("secretDigest");
    expect(output).not.toContain("jwt-secret-token");
    expect(output).not.toContain("0123456789abcdef0123456789abcdef");
    expect(output).not.toContain("jwt-signing-secret-must-be-redacted");
    expect(output).not.toContain("db-secret-pass");
    expect(output).not.toContain("nested-pass");
    expect(output).not.toContain("api-key-123");
    expect(output).not.toContain("top-secret");
    expect(output).not.toContain("secret-bearer");
    expect(output).not.toContain("secret-cookie");
    expect(output).not.toContain("com.termux/files/home/private-media");
    expect(output).not.toContain("/private/media/file.pdf");
    expect(output).not.toContain("/private/media/tmp/part.part");
    expect(output).not.toContain("/nested/private/media");
    expect(output).not.toContain("123e4567-e89b-12d3-a456-426614174000.png");
    expect(output).toContain("[REDACTED]");

    expect(
      sanitizeUrlForLogging("/api/auth/refresh?refreshToken=raw-secret-tok&page=2")
    ).toBe("/api/auth/refresh?refreshToken=[REDACTED]&page=2");
    expect(
      sanitizeUrlForLogging("/api/auth/refresh?a=1;refreshToken=MYSECRET")
    ).toBe("/api/auth/refresh?a=1;refreshToken=[REDACTED]");
    expect(sanitizeUrlForLogging("/api/auth/me#access_token=MYSECRET")).toBe(
      "/api/auth/me#[REDACTED]"
    );
    expect(sanitizeUrlForLogging("/api/auth/me?page=1#token=MYSECRET")).toBe(
      "/api/auth/me?page=1#[REDACTED]"
    );
    expect(sanitizeUrlForLogging("/api/auth/refresh?%74oken%ZZ=MYSECRET")).toBe(
      "/api/auth/refresh?%74oken%ZZ=[REDACTED]"
    );
    expect(sanitizeUrlForLogging("/api/auth/refresh?cookie=MYCOOKIE&pwd=MYPASS")).toBe(
      "/api/auth/refresh?cookie=[REDACTED]&pwd=[REDACTED]"
    );
    expect(sanitizeUrlForLogging("http://admin:MYPASS@127.0.0.1:3000/api/health")).toBe(
      "http://[REDACTED]@127.0.0.1:3000/api/health"
    );

    // Verify DrizzleQueryError parameter dumps never leak password/token hashes into logs or stderr.
    const secretHash = "$argon2id$v=19$m=19456,t=2,p=1$fakeSalt12345678901234$fakeDigestValue";
    const fakeDrizzleErr = Object.assign(
      new Error(`Failed query: insert into "users" values ($1)\nparams: ${secretHash}`),
      {
        query: 'insert into "users" values ($1)',
        params: [secretHash],
        cause: { code: "23505", constraint: "users_email_uidx" },
      }
    );
    const serializedErr = sanitizeErrorForLogging(fakeDrizzleErr);
    expect(JSON.stringify(serializedErr)).not.toContain(secretHash);
    expect(serializedErr.params).toBeUndefined();
    expect(serializedErr.query).toBeUndefined();
    expect(serializedErr.pgCode).toBe("23505");
    expect(sanitizeErrorMessage(fakeDrizzleErr)).not.toContain(secretHash);

    // Verify private media storage filesystem paths are scrubbed from serialized fs errors.
    const privateStorageRoot = path.resolve(os.tmpdir(), "secret-private-media-root");
    const fakeFsErr = Object.assign(
      new Error(`ENOENT: no such file or directory, open '${path.join(privateStorageRoot, "primary-cv", "cv.pdf")}'`),
      {
        code: "ENOENT",
        path: path.join(privateStorageRoot, "primary-cv", "cv.pdf"),
        dest: path.join(privateStorageRoot, "tmp", "part.part"),
      }
    );
    const serializedFsErr = sanitizeErrorForLogging(fakeFsErr, privateStorageRoot);
    expect(serializedFsErr.path).toBeUndefined();
    expect(serializedFsErr.dest).toBeUndefined();
    expect(JSON.stringify(serializedFsErr)).not.toContain("secret-private-media-root");
    expect(JSON.stringify(serializedFsErr)).toContain("[REDACTED_STORAGE_DIR]");
  });

  it("writes rotated local log files via pino-roll with ISO timestamps", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-logs-"));
    try {
      const env = parseEnv({
        NODE_ENV: "test",
        LOG_DIR: tmpDir,
        LOG_MAX_SIZE: "1m",
        LOG_MAX_FILES: "3",
        LOG_FREQUENCY: "daily",
        LOG_TO_FILE: "true",
        LOG_TO_STDOUT: "false",
      });

      const opts = createLoggerOptions({ env });
      const logger = pino(opts);
      logger.info({ event: "rotation-smoke-test" }, "hello rotating log");

      // Wait briefly for pino-roll worker transport to flush and close cleanly.
      await new Promise<void>((resolve) => {
        logger.flush(() => resolve());
      });
      await new Promise((resolve) => setTimeout(resolve, 250));

      const files = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".log"));
      expect(files.length).toBeGreaterThanOrEqual(1);

      const content = fs.readFileSync(path.join(tmpDir, files[0]!), "utf8");
      const firstLine = content.trim().split("\n")[0];
      expect(firstLine).toBeTruthy();
      const parsed = JSON.parse(firstLine!) as Record<string, unknown>;
      expect(parsed.msg).toBe("hello rotating log");
      expect(typeof parsed.time).toBe("string");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

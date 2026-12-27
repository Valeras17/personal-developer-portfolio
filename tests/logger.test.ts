import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/server/config/env.js";
import { createLoggerOptions } from "../src/server/logging/logger.js";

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
        token: "jwt-secret-token",
        connectionString: "postgresql://user:db-secret-pass@127.0.0.1:5432/db",
        nested: { apiKey: "api-key-123", secret: "top-secret", databaseUrl: "postgresql://u:nested-pass@127.0.0.1:5432/db" },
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
    expect(output).not.toContain("jwt-secret-token");
    expect(output).not.toContain("db-secret-pass");
    expect(output).not.toContain("nested-pass");
    expect(output).not.toContain("api-key-123");
    expect(output).not.toContain("top-secret");
    expect(output).not.toContain("secret-bearer");
    expect(output).not.toContain("secret-cookie");
    expect(output).toContain("[REDACTED]");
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

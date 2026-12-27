import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/server/config/env.js";

const VALID_TEST_DB_URL = "postgresql://portfolio_user:placeholder@127.0.0.1:55432/personal_portfolio_test";
const VALID_TEST_JWT_SECRET = "a9f8e7d6c5b4a39281706f5e4d3c2b1a9f8e7d6c5b4a39281706f5e4d3c2b1a0";

describe("parseEnv", () => {
  it("applies safe defaults in test mode when DATABASE_URL is omitted", () => {
    const env = parseEnv({ NODE_ENV: "test" });

    expect(env.NODE_ENV).toBe("test");
    expect(env.HOST).toBe("127.0.0.1");
    expect(env.PORT).toBe(3000);
    expect(env.PUBLIC_SITE_URL).toBe("http://127.0.0.1:3000");
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.DB_POOL_MAX).toBe(10);
    expect(env.DB_IDLE_TIMEOUT_MS).toBe(30000);
    expect(env.DB_CONNECTION_TIMEOUT_MS).toBe(5000);
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.LOG_DIR).toBe("./logs");
    expect(env.LOG_MAX_SIZE).toBe("10m");
    expect(env.LOG_MAX_FILES).toBe(7);
    expect(env.LOG_FREQUENCY).toBe("daily");
    expect(env.LOG_TO_FILE).toBe(true);
    expect(env.LOG_TO_STDOUT).toBe(true);
    expect(env.MEDIA_STORAGE_DIR).toBe("./storage/media");
    expect(env.MEDIA_MAX_IMAGE_BYTES).toBe(10 * 1024 * 1024);
    expect(env.MEDIA_MAX_VIDEO_BYTES).toBe(25 * 1024 * 1024);
    expect(env.MEDIA_MAX_PDF_BYTES).toBe(15 * 1024 * 1024);
    expect(env.MEDIA_MAX_TOTAL_BYTES).toBe(500 * 1024 * 1024);
    expect(env.MEDIA_MAX_CONCURRENT_UPLOADS).toBe(3);
    expect(env.CONTACT_RATE_LIMIT_WINDOW_MS).toBe(900_000);
    expect(env.CONTACT_RATE_LIMIT_MAX_IP).toBe(5);
    expect(env.CONTACT_RATE_LIMIT_MAX_ENTRIES).toBe(10_000);
  });

  it("requires DATABASE_URL and strong JWT_ACCESS_SECRET in development and production modes", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ DATABASE_URL: VALID_TEST_DB_URL })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => parseEnv({ NODE_ENV: "production", DATABASE_URL: VALID_TEST_DB_URL })).toThrow(
      /JWT_ACCESS_SECRET/
    );
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: VALID_TEST_DB_URL,
        JWT_ACCESS_SECRET: "CHANGE_ME_GENERATE_A_RANDOM_SECRET_AT_LEAST_32_CHARS",
      })
    ).toThrow(/placeholder|high-entropy/i);
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: VALID_TEST_DB_URL,
        JWT_ACCESS_SECRET: " ".repeat(40),
      })
    ).toThrow(/JWT_ACCESS_SECRET/);
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: VALID_TEST_DB_URL,
        JWT_ACCESS_SECRET: "a".repeat(48),
      })
    ).toThrow(/high-entropy/i);
  });

  it("normalizes trailing slashes on PUBLIC_SITE_URL and parses DB/auth/proxy/boolean settings", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      HOST: "0.0.0.0",
      PORT: "8080",
      PUBLIC_SITE_URL: "https://portfolio.example.org///",
      TRUST_PROXY: "loopback",
      DATABASE_URL: VALID_TEST_DB_URL,
      JWT_ACCESS_SECRET: VALID_TEST_JWT_SECRET,
      DB_POOL_MAX: "8",
      DB_IDLE_TIMEOUT_MS: "15000",
      DB_CONNECTION_TIMEOUT_MS: "3000",
      LOG_TO_FILE: "1",
      LOG_TO_STDOUT: "0",
      LOG_MAX_SIZE: "25m",
      LOG_MAX_FILES: "14",
    });

    expect(env.NODE_ENV).toBe("production");
    expect(env.PORT).toBe(8080);
    expect(env.PUBLIC_SITE_URL).toBe("https://portfolio.example.org");
    expect(env.TRUST_PROXY).toBe("loopback");
    expect(parseEnv({ NODE_ENV: "test", TRUST_PROXY: "hops:1" }).TRUST_PROXY).toBe(1);
    expect(parseEnv({ NODE_ENV: "test", TRUST_PROXY: "127.0.0.1,::1" }).TRUST_PROXY).toEqual([
      "127.0.0.1",
      "::1",
    ]);
    expect(env.DATABASE_URL).toBe(VALID_TEST_DB_URL);
    expect(env.JWT_ACCESS_SECRET).toBe(VALID_TEST_JWT_SECRET);
    expect(env.DB_POOL_MAX).toBe(8);
    expect(env.DB_IDLE_TIMEOUT_MS).toBe(15000);
    expect(env.DB_CONNECTION_TIMEOUT_MS).toBe(3000);
    expect(env.LOG_TO_FILE).toBe(true);
    expect(env.LOG_TO_STDOUT).toBe(false);
  });

  it("rejects invalid port, URL, DATABASE_URL, wildcard TRUST_PROXY, and log size values", () => {
    expect(() => parseEnv({ NODE_ENV: "test", PORT: "99999" })).toThrow(/PORT/);
    expect(() => parseEnv({ NODE_ENV: "test", PUBLIC_SITE_URL: "not-a-url" })).toThrow(
      /PUBLIC_SITE_URL/
    );
    expect(() => parseEnv({ NODE_ENV: "test", PUBLIC_SITE_URL: "ftp://example.com" })).toThrow(
      /PUBLIC_SITE_URL/
    );
    expect(() =>
      parseEnv({ NODE_ENV: "test", PUBLIC_SITE_URL: "https://user:pass@example.com" })
    ).toThrow(/PUBLIC_SITE_URL/);
    expect(() =>
      parseEnv({ NODE_ENV: "test", DATABASE_URL: "http://example.com/not-postgres" })
    ).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ NODE_ENV: "test", LOG_MAX_SIZE: "huge" })).toThrow(/LOG_MAX_SIZE/);
    expect(() => parseEnv({ NODE_ENV: "test", TRUST_PROXY: "true" })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ NODE_ENV: "test", TRUST_PROXY: "1" })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ NODE_ENV: "test", TRUST_PROXY: "maybe" })).toThrow(/TRUST_PROXY/);
    expect(() =>
      parseEnv({ NODE_ENV: "test", MEDIA_MAX_VIDEO_BYTES: String(200 * 1024 * 1024) })
    ).toThrow(/MEDIA_MAX_VIDEO_BYTES/);
    expect(() => parseEnv({ NODE_ENV: "test", MEDIA_MAX_CONCURRENT_UPLOADS: "0" })).toThrow(
      /MEDIA_MAX_CONCURRENT_UPLOADS/
    );
    expect(() => parseEnv({ NODE_ENV: "test", CONTACT_RATE_LIMIT_MAX_IP: "0" })).toThrow(
      /CONTACT_RATE_LIMIT_MAX_IP/
    );
  });
});

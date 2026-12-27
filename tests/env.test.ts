import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/server/config/env.js";

const VALID_TEST_DB_URL = "postgresql://portfolio_user:placeholder@127.0.0.1:55432/personal_portfolio_test";

describe("parseEnv", () => {
  it("applies safe defaults in test mode when DATABASE_URL is omitted", () => {
    const env = parseEnv({ NODE_ENV: "test" });

    expect(env.NODE_ENV).toBe("test");
    expect(env.HOST).toBe("127.0.0.1");
    expect(env.PORT).toBe(3000);
    expect(env.PUBLIC_SITE_URL).toBe("http://127.0.0.1:3000");
    expect(env.TRUST_PROXY).toBe(true);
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
  });

  it("requires DATABASE_URL in development and production modes", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });

  it("normalizes trailing slashes on PUBLIC_SITE_URL and parses DB/boolean settings", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      HOST: "0.0.0.0",
      PORT: "8080",
      PUBLIC_SITE_URL: "https://portfolio.example.org///",
      TRUST_PROXY: "false",
      DATABASE_URL: VALID_TEST_DB_URL,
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
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.DATABASE_URL).toBe(VALID_TEST_DB_URL);
    expect(env.DB_POOL_MAX).toBe(8);
    expect(env.DB_IDLE_TIMEOUT_MS).toBe(15000);
    expect(env.DB_CONNECTION_TIMEOUT_MS).toBe(3000);
    expect(env.LOG_TO_FILE).toBe(true);
    expect(env.LOG_TO_STDOUT).toBe(false);
  });

  it("rejects invalid port, URL, DATABASE_URL, and log size values", () => {
    expect(() => parseEnv({ NODE_ENV: "test", PORT: "99999" })).toThrow(/PORT/);
    expect(() => parseEnv({ NODE_ENV: "test", PUBLIC_SITE_URL: "not-a-url" })).toThrow(
      /PUBLIC_SITE_URL/
    );
    expect(() =>
      parseEnv({ NODE_ENV: "test", DATABASE_URL: "http://example.com/not-postgres" })
    ).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ NODE_ENV: "test", LOG_MAX_SIZE: "huge" })).toThrow(/LOG_MAX_SIZE/);
    expect(() => parseEnv({ NODE_ENV: "test", TRUST_PROXY: "maybe" })).toThrow(/TRUST_PROXY/);
  });
});

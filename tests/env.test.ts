import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/server/config/env.js";

describe("parseEnv", () => {
  it("applies safe defaults when environment variables are omitted", () => {
    const env = parseEnv({});

    expect(env.NODE_ENV).toBe("development");
    expect(env.HOST).toBe("127.0.0.1");
    expect(env.PORT).toBe(3000);
    expect(env.PUBLIC_SITE_URL).toBe("http://127.0.0.1:3000");
    expect(env.TRUST_PROXY).toBe(true);
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.LOG_DIR).toBe("./logs");
    expect(env.LOG_MAX_SIZE).toBe("10m");
    expect(env.LOG_MAX_FILES).toBe(7);
    expect(env.LOG_FREQUENCY).toBe("daily");
    expect(env.LOG_TO_FILE).toBe(true);
    expect(env.LOG_TO_STDOUT).toBe(true);
  });

  it("normalizes trailing slashes on PUBLIC_SITE_URL and parses boolean flags", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      HOST: "0.0.0.0",
      PORT: "8080",
      PUBLIC_SITE_URL: "https://portfolio.example.org///",
      TRUST_PROXY: "false",
      LOG_TO_FILE: "1",
      LOG_TO_STDOUT: "0",
      LOG_MAX_SIZE: "25m",
      LOG_MAX_FILES: "14",
    });

    expect(env.NODE_ENV).toBe("production");
    expect(env.PORT).toBe(8080);
    expect(env.PUBLIC_SITE_URL).toBe("https://portfolio.example.org");
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.LOG_TO_FILE).toBe(true);
    expect(env.LOG_TO_STDOUT).toBe(false);
  });

  it("rejects invalid port, URL, and log size values", () => {
    expect(() => parseEnv({ PORT: "99999" })).toThrow(/PORT/);
    expect(() => parseEnv({ PUBLIC_SITE_URL: "not-a-url" })).toThrow(/PUBLIC_SITE_URL/);
    expect(() => parseEnv({ LOG_MAX_SIZE: "huge" })).toThrow(/LOG_MAX_SIZE/);
    expect(() => parseEnv({ TRUST_PROXY: "maybe" })).toThrow(/TRUST_PROXY/);
  });
});

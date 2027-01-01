import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "@portfolio/shared";
import { loadConfig } from "../../config/env.js";
import { createHealthRouter } from "./health.routes.js";

describe("GET /api/health PostgreSQL readiness probe", () => {
  const config = loadConfig({ NODE_ENV: "test" });

  it("reports connected and ok when PostgreSQL ping succeeds", async () => {
    const app = express();
    app.use(
      "/api/health",
      createHealthRouter(config, undefined, {
        pingPostgres: async () => undefined,
      }),
    );

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    const parsed = healthResponseSchema.parse(res.body);
    expect(parsed.status).toBe("ok");
    expect(parsed.dependencies.postgres).toBe("connected");
    expect(parsed.dependencies.mongodbAtlas).toBe("not_configured");
  });

  it("reports unavailable and degraded without leaking error details when ping fails", async () => {
    const app = express();
    app.use(
      "/api/health",
      createHealthRouter(config, undefined, {
        pingPostgres: async () => {
          throw new Error("ECONNREFUSED postgres://secret@127.0.0.1:5432");
        },
      }),
    );

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    const parsed = healthResponseSchema.parse(res.body);
    expect(parsed.status).toBe("degraded");
    expect(parsed.dependencies.postgres).toBe("unavailable");

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain("ECONNREFUSED");
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("stack");
  });

  it("reports unavailable and degraded when PostgreSQL ping times out", async () => {
    const app = express();
    let timer: NodeJS.Timeout | undefined;
    app.use(
      "/api/health",
      createHealthRouter(config, undefined, {
        probeTimeoutMs: 50,
        pingPostgres: async () =>
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, 500);
          }),
      }),
    );

    try {
      const res = await request(app).get("/api/health");

      expect(res.status).toBe(200);
      const parsed = healthResponseSchema.parse(res.body);
      expect(parsed.status).toBe("degraded");
      expect(parsed.dependencies.postgres).toBe("unavailable");
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  });
});

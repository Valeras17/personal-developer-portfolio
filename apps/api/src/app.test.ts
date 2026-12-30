import request from "supertest";
import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "@portfolio/shared";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";

describe("Express API foundation", () => {
  const config = loadConfig({ NODE_ENV: "test" });
  const app = createApp(config);

  it("responds to GET /api/health with a valid HealthResponse and security headers", async () => {
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");

    const parsed = healthResponseSchema.parse(res.body);
    expect(parsed.service).toBe("portfolio-api");
    expect(parsed.status).toBe("ok");
  });

  it("returns structured JSON 404 for unknown API routes without stack traces", async () => {
    const res = await request(app).get("/api/non-existent-endpoint");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "The requested API resource was not found.",
      },
    });
  });
});

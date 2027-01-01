import crypto from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { healthResponseSchema } from "@portfolio/shared";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createDb, type DatabaseHandle } from "../../db/client.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb("GET /api/health (Supertest + live PostgreSQL 18)", () => {
  let handle: DatabaseHandle;

  beforeAll(() => {
    handle = createDb(testDatabaseUrl!);
  });

  afterAll(async () => {
    await handle.close();
  });

  it("executes SELECT 1 and returns postgres connected", async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      TOTP_ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
      SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
      CSRF_SECRET: crypto.randomBytes(32).toString("hex"),
    });
    const app = createApp(config, { db: handle.db });

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    const parsed = healthResponseSchema.parse(res.body);
    expect(parsed.status).toBe("ok");
    expect(parsed.dependencies.postgres).toBe("connected");
  });
});

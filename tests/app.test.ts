import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/server/app.js";
import { parseEnv } from "../src/server/config/env.js";

describe("Fastify + Astro SSR modular monolith", () => {
  it("serves /api/health and logs HTTP request and response status code", async () => {
    const logLines: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString("utf8"));
        callback();
      },
    });

    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: "https://portfolio.example.test",
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const app = await buildApp({ env, enableWeb: false, logStream });
    try {
      const res = await app.inject({ method: "GET", url: "/api/health" });
      expect(res.statusCode).toBe(200);

      const body = res.json<{
        status: string;
        service: string;
        timestamp: string;
        uptimeSeconds: number;
      }>();
      expect(body.status).toBe("ok");
      expect(body.service).toBe("personal-developer-portfolio");
      expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
      expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);

      const combinedLogs = logLines.join("");
      expect(combinedLogs).toContain("/api/health");
      expect(combinedLogs).toContain('"statusCode":200');
    } finally {
      await app.close();
    }
  });

  it("serves the built Astro 7 SSR page with React 19 island and static client assets", async () => {
    const webDistDir = path.resolve(process.cwd(), "dist", "web");
    const hasBuild = fs.existsSync(path.join(webDistDir, "server", "entry.mjs"));
    expect(hasBuild, "Run `npm run build` before running SSR integration tests").toBe(true);

    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: "https://portfolio.example.test",
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const app = await buildApp({ env, webDistDir, enableWeb: true });
    try {
      const homeRes = await app.inject({ method: "GET", url: "/" });
      expect(homeRes.statusCode).toBe(200);
      expect(homeRes.headers["content-type"]).toContain("text/html");
      expect(homeRes.body).toMatch(/<h1[^>]*>Personal Developer Portfolio<\/h1>/);
      expect(homeRes.body).toContain(
        '<link rel="canonical" href="https://portfolio.example.test/">'
      );
      expect(homeRes.body).toContain("astro-island");
      expect(homeRes.body).toMatch(/Theme:\s*(?:<!--\s*-->)?Dark/);

      // Verify a real built client asset from /_astro/ is served via @fastify/static.
      const astroDir = path.join(webDistDir, "client", "_astro");
      const assetFiles = fs.readdirSync(astroDir);
      expect(assetFiles.length).toBeGreaterThan(0);

      const assetRes = await app.inject({
        method: "GET",
        url: `/_astro/${assetFiles[0]}`,
      });
      expect(assetRes.statusCode).toBe(200);

      // Verify /api/health continues working alongside Astro SSR middleware.
      const healthRes = await app.inject({ method: "GET", url: "/api/health" });
      expect(healthRes.statusCode).toBe(200);
      expect(healthRes.json<{ status: string }>().status).toBe("ok");

      // Verify /admin renders React 19 Admin CMS island with strict noindex & no-store headers.
      const adminRes = await app.inject({ method: "GET", url: "/admin" });
      expect(adminRes.statusCode).toBe(200);
      expect(adminRes.headers["content-type"]).toContain("text/html");
      expect(adminRes.headers["x-robots-tag"]).toBe("noindex, nofollow");
      expect(adminRes.headers["cache-control"]).toBe("private, no-store");
      expect(adminRes.body).toContain('<meta name="robots" content="noindex, nofollow">');
      expect(adminRes.body).not.toContain('rel="canonical"');
      expect(adminRes.body).toContain("astro-island");

      // Verify unknown routes return 404.
      const notFoundRes = await app.inject({ method: "GET", url: "/does-not-exist" });
      expect(notFoundRes.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

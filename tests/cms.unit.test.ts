import { describe, expect, it } from "vitest";
import {
  CMS_PERMISSIONS,
  getPermissionsForRoles,
  hasPermission,
  ROLE_PERMISSIONS,
} from "../src/server/modules/auth/index.js";
import {
  createEducationSchema,
  createExperienceSchema,
  createProjectSchema,
  upsertSiteProfileSchema,
} from "../src/server/modules/cms/validation.js";
import { ContactRateLimiter } from "../src/server/modules/contact/index.js";

describe("RBAC Permissions, CMS Validation & Contact Rate Limiting (Unit)", () => {
  describe("Authoritative v1 Role Permission Matrix", () => {
    it("grants OWNER and ADMIN identical full administrative permissions", () => {
      expect(getPermissionsForRoles(["OWNER"])).toEqual([...CMS_PERMISSIONS]);
      expect(getPermissionsForRoles(["ADMIN"])).toEqual([...CMS_PERMISSIONS]);
      expect(ROLE_PERMISSIONS.OWNER).toEqual(ROLE_PERMISSIONS.ADMIN);
    });

    it("grants EDITOR create/edit/media-write/inbox-write while strictly denying publish, delete, site profile, and primary CV changes", () => {
      const perms = getPermissionsForRoles(["EDITOR"]);
      expect(perms).toContain("cms:read");
      expect(perms).toContain("cms:write");
      expect(perms).toContain("media:read");
      expect(perms).toContain("media:write");
      expect(perms).toContain("inbox:read");
      expect(perms).toContain("inbox:write");

      expect(hasPermission(["EDITOR"], "cms:publish")).toBe(false);
      expect(hasPermission(["EDITOR"], "cms:delete")).toBe(false);
      expect(hasPermission(["EDITOR"], "profile:write")).toBe(false);
      expect(hasPermission(["EDITOR"], "cv:write")).toBe(false);
      expect(hasPermission(["EDITOR"], "media:delete")).toBe(false);
      expect(hasPermission(["EDITOR"], "inbox:delete")).toBe(false);
    });

    it("restricts VIEWER strictly to read-only permissions", () => {
      expect(getPermissionsForRoles(["VIEWER"])).toEqual([
        "cms:read",
        "media:read",
        "inbox:read",
      ]);
      expect(hasPermission(["VIEWER"], "cms:write")).toBe(false);
      expect(hasPermission(["VIEWER"], "cms:publish")).toBe(false);
      expect(hasPermission(["VIEWER"], "cms:delete")).toBe(false);
      expect(hasPermission(["VIEWER"], "profile:write")).toBe(false);
      expect(hasPermission(["VIEWER"], "cv:write")).toBe(false);
      expect(hasPermission(["VIEWER"], "media:write")).toBe(false);
      expect(hasPermission(["VIEWER"], "media:delete")).toBe(false);
      expect(hasPermission(["VIEWER"], "inbox:write")).toBe(false);
      expect(hasPermission(["VIEWER"], "inbox:delete")).toBe(false);
    });
  });

  describe("CMS Zod Validation & XSS/URL/Date Guardrails", () => {
    it("rejects unsafe javascript:/data:/credential URLs and invalid slugs on projects", () => {
      const base = {
        slug: "stellar-api",
        title: "Stellar API",
        summary: "Fastify backend",
        description: "Detailed technical overview.",
      };

      expect(createProjectSchema.safeParse(base).success).toBe(true);
      expect(
        createProjectSchema.safeParse({
          ...base,
          githubUrl: "https://github.com/Valeras17/repo",
          liveDemoUrl: "https://demo.example.org/app",
        }).success
      ).toBe(true);

      // Unsafe protocols and embedded credentials rejected
      expect(
        createProjectSchema.safeParse({ ...base, githubUrl: "javascript:alert(1)" }).success
      ).toBe(false);
      expect(
        createProjectSchema.safeParse({ ...base, liveDemoUrl: "data:text/html,<script>" }).success
      ).toBe(false);
      expect(
        createProjectSchema.safeParse({ ...base, githubUrl: "https://user:pass@github.com/a" })
          .success
      ).toBe(false);

      // Malformed slug & unknown extra fields rejected
      expect(createProjectSchema.safeParse({ ...base, slug: "../bad-slug" }).success).toBe(false);
      expect(
        createProjectSchema.safeParse({ ...base, unexpectedAdminFlag: true }).success
      ).toBe(false);
    });

    it("rejects impossible calendar dates and inverted date ranges on experience & education", () => {
      expect(
        createExperienceSchema.safeParse({
          roleTitle: "Engineer",
          organization: "Orbital Labs",
          summary: "Built systems",
          startDate: "2024-02-30", // impossible calendar date
        }).success
      ).toBe(false);

      expect(
        createExperienceSchema.safeParse({
          roleTitle: "Engineer",
          organization: "Orbital Labs",
          summary: "Built systems",
          startDate: "2025-05-01",
          endDate: "2024-01-01",
        }).success
      ).toBe(false);

      expect(
        createEducationSchema.safeParse({
          entryType: "certification",
          title: "Cloud Architect",
          institution: "Institute",
          startDate: "2025-06-01",
          endDate: "2025-05-01",
        }).success
      ).toBe(false);

      expect(
        upsertSiteProfileSchema.safeParse({
          siteTitle: "Portfolio",
          headline: "Full Stack Engineer",
          intro: "Building systems.",
          aboutHeading: "About",
          aboutBio: "Detailed bio.",
          defaultSeoDescription: "SEO description.",
          contactEmail: "not-an-email",
        }).success
      ).toBe(false);
    });
  });

  describe("ContactRateLimiter (Bounded, Non-Evicting, Collision-Free)", () => {
    it("enforces per-IP limits, isolates IPs, resets after window, and fails closed without evicting active counters", () => {
      let nowMs = 1_000_000;
      const limiter = new ContactRateLimiter({
        windowMs: 60_000,
        maxSubmissionsPerIp: 2,
        maxEntries: 2,
        cleanupIntervalMs: 0,
        now: () => nowMs,
      });

      try {
        // IP-1 allowed twice, blocked on 3rd
        expect(limiter.consume("203.0.113.10").allowed).toBe(true);
        expect(limiter.consume("203.0.113.10").allowed).toBe(true);
        const blocked = limiter.consume("203.0.113.10");
        expect(blocked.allowed).toBe(false);
        expect(blocked.retryAfterSeconds).toBe(60);

        // IP-2 isolated and allowed independently
        expect(limiter.consume("203.0.113.11").allowed).toBe(true);
        expect(limiter.size()).toBe(2);

        // Capacity saturated (maxEntries=2): IP-3 fails closed WITHOUT evicting IP-1's locked counter!
        expect(limiter.consume("203.0.113.12").allowed).toBe(false);
        expect(limiter.consume("203.0.113.10").allowed).toBe(false);

        // Advance clock past window -> expired entries prune cleanly and IP-1/IP-3 succeed again
        nowMs += 61_000;
        expect(limiter.consume("203.0.113.12").allowed).toBe(true);
        expect(limiter.consume("203.0.113.10").allowed).toBe(true);
      } finally {
        limiter.dispose();
      }
    });
  });
});

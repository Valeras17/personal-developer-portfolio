import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { generate } from "otplib";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig, type ApiConfig } from "../../config/env.js";
import {
  createDb,
  type DatabaseHandle,
  mediaAssets,
  ownerRecoveryCodes,
  ownerUsers,
  projects,
  runMigrations,
  sessions,
  siteProfile,
} from "../../db/index.js";
import {
  bootstrapOwner,
  PasswordService,
  RecoveryCodesService,
  SecretCipherService,
  SessionService,
  TotpService,
} from "../auth/index.js";
import { LocalMediaStorageService } from "../media/index.js";
import { makeMp4Fixture, makePngFixture } from "../media/media.fixtures.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

const TEST_TOTP_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_CSRF_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_OWNER_PASSWORD = "ProjectsApi!Owner#Password2026";

function extractCookie(headers: Record<string, unknown>, name: string): string {
  const raw = headers["set-cookie"];
  const list = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
  const found = list.find((item) => item.startsWith(`${name}=`));
  if (!found) return "";
  return (found.split(";")[0] ?? "").slice(name.length + 1);
}

describeDb("Projects API: Public Discovery & Owner CRUD (Supertest + PostgreSQL 18)", () => {
  let handle: DatabaseHandle;
  let config: ApiConfig;
  let passwordService: PasswordService;
  let totpService: TotpService;
  let recoveryCodesService: RecoveryCodesService;
  let sessionService: SessionService;

  beforeAll(async () => {
    handle = createDb(testDatabaseUrl!);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await handle.db.execute(sql`CREATE SCHEMA public`);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await runMigrations(handle.db);

    config = loadConfig({
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      TOTP_ENCRYPTION_KEY: TEST_TOTP_KEY_HEX,
      SESSION_SECRET: TEST_SESSION_SECRET,
      CSRF_SECRET: TEST_CSRF_SECRET,
      PUBLIC_SITE_URL: "https://portfolio.example.dev",
      RATE_LIMIT_LOGIN_MAX: "100",
      RATE_LIMIT_2FA_MAX: "100",
      RATE_LIMIT_AUTH_SESSION_MAX: "200",
    });

    passwordService = new PasswordService();
    totpService = new TotpService(new SecretCipherService(TEST_TOTP_KEY_HEX));
    recoveryCodesService = new RecoveryCodesService(TEST_TOTP_KEY_HEX);
    sessionService = new SessionService(handle.db, {
      sessionSecret: TEST_SESSION_SECRET,
      ttlHours: 24,
    });
  });

  beforeEach(async () => {
    await handle.db.delete(siteProfile);
    await handle.db.delete(mediaAssets);
    await handle.db.delete(projects);
    await handle.db.delete(sessions);
    await handle.db.delete(ownerRecoveryCodes);
    await handle.db.delete(ownerUsers);
  });

  afterAll(async () => {
    if (handle) {
      await handle.close();
    }
  });

  function makeApp() {
    return createApp(config, {
      db: handle.db,
      passwordService,
      totpService,
      recoveryCodesService,
      sessionService,
    });
  }

  async function loginOwner(app: ReturnType<typeof makeApp>) {
    const owner = await bootstrapOwner(
      handle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: "projects_owner",
        email: "owner@portfolio.dev",
        password: TEST_OWNER_PASSWORD,
      },
    );

    const totpCode = await generate({ secret: owner.manualTotpSecret });
    const loginRes = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
      totpCode,
    });

    const sessionToken = extractCookie(loginRes.headers, "portfolio_session");
    const csrfRes = await request(app)
      .get("/api/auth/csrf")
      .set("Cookie", `portfolio_session=${sessionToken}`);

    return {
      cookie: `portfolio_session=${sessionToken}`,
      csrfToken: csrfRes.body.csrfToken as string,
    };
  }

  it("enforces draft isolation, featured ordering, slug detail lookup, and Owner CRUD lifecycle", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Unauthenticated & missing CSRF rejected
    expect((await request(app).get("/api/admin/projects")).status).toBe(401);
    expect((await request(app).post("/api/admin/projects").send({})).status).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/admin/projects")
          .set("Cookie", auth.cookie)
          .send({ slug: "test-proj", title: "Test", summary: "A valid summary text." })
      ).status,
    ).toBe(403);

    // Create 1 draft and 2 published projects (one featured with higher sortOrder, one non-featured with lower sortOrder)
    const draftRes = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "secret-draft",
        title: "Unpublished Draft Project",
        summary: "Work in progress not ready for public display.",
        technologies: ["TypeScript", "Docker"],
        status: "draft",
        featured: true,
        sortOrder: 0,
      });
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.project.status).toBe("draft");
    expect(draftRes.body.project.publishedAt).toBeNull();

    const regularRes = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "cli-toolkit",
        title: "CLI Toolkit",
        summary: "Developer automation CLI.",
        purpose: "Streamline repetitive tasks.",
        challenges: "Cross-platform shell differences.",
        implementation: "Built in Node.js 24 and TypeScript.",
        technologies: ["Node.js", "TypeScript"],
        repoUrl: "https://github.com/Valeras17/cli-toolkit",
        status: "published",
        featured: false,
        sortOrder: 0,
      });
    expect(regularRes.status).toBe(201);
    expect(regularRes.body.project.publishedAt).not.toBeNull();

    const featuredRes = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "self-hosted-portfolio",
        title: "Self-Hosted Portfolio",
        summary: "Full-stack portfolio running on Android Termux.",
        purpose: "Demonstrate production full-stack engineering.",
        challenges: "ARM64 binary compatibility and Cloudflare tunneling.",
        implementation: "Next.js standalone, Express 5, PostgreSQL 18.",
        technologies: ["Next.js", "PostgreSQL", "Express"],
        repoUrl: "https://github.com/Valeras17/personal-developer-portfolio",
        liveUrl: "https://demo.example.com",
        status: "published",
        featured: true,
        sortOrder: 1,
      });
    expect(featuredRes.status).toBe(201);

    // Duplicate slug rejected with 409
    const dupSlug = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "cli-toolkit",
        title: "Duplicate Slug",
        summary: "Should fail due to unique slug constraint.",
      });
    expect(dupSlug.status).toBe(409);
    expect(dupSlug.body.error.code).toBe("DUPLICATE_SLUG");

    // Public list excludes drafts and orders featured first
    const pubList = await request(app).get("/api/projects");
    expect(pubList.status).toBe(200);
    expect(pubList.body.projects.map((p: { slug: string }) => p.slug)).toEqual([
      "self-hosted-portfolio",
      "cli-toolkit",
    ]);
    // Public responses never include admin-only `status` or internal fields
    expect("status" in pubList.body.projects[0]).toBe(false);

    // Filter by featured=true and technology
    const onlyFeatured = await request(app).get("/api/projects?featured=true");
    expect(onlyFeatured.status).toBe(200);
    expect(onlyFeatured.body.projects).toHaveLength(1);
    expect(onlyFeatured.body.projects[0].slug).toBe("self-hosted-portfolio");

    const byTech = await request(app).get("/api/projects?technology=postgresql");
    expect(byTech.status).toBe(200);
    expect(byTech.body.projects).toHaveLength(1);
    expect(byTech.body.projects[0].slug).toBe("self-hosted-portfolio");

    // Public detail by slug returns full detail for published project
    const detail = await request(app).get("/api/projects/self-hosted-portfolio");
    expect(detail.status).toBe(200);
    expect(detail.body.project.purpose).toContain("production full-stack");
    expect(detail.body.project.implementation).toContain("PostgreSQL 18");

    // Draft slug and unknown slug BOTH return consistent 404
    const draftPublic = await request(app).get("/api/projects/secret-draft");
    const unknownPublic = await request(app).get("/api/projects/does-not-exist");
    expect(draftPublic.status).toBe(404);
    expect(unknownPublic.status).toBe(404);
    expect(draftPublic.body).toEqual(unknownPublic.body);

    // Owner can list all projects including drafts and fetch draft by ID
    const adminList = await request(app).get("/api/admin/projects").set("Cookie", auth.cookie);
    expect(adminList.status).toBe(200);
    expect(adminList.body.projects).toHaveLength(3);

    const adminDraft = await request(app)
      .get(`/api/admin/projects/${draftRes.body.project.id}`)
      .set("Cookie", auth.cookie);
    expect(adminDraft.status).toBe(200);
    expect(adminDraft.body.project.slug).toBe("secret-draft");

    // Owner publishes draft -> becomes publicly visible; omitted fields preserved
    const publishRes = await request(app)
      .patch(`/api/admin/projects/${draftRes.body.project.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ status: "published", sortOrder: 2 });
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.project.status).toBe("published");
    expect(publishRes.body.project.publishedAt).not.toBeNull();
    expect(publishRes.body.project.technologies).toEqual(["TypeScript", "Docker"]);

    expect((await request(app).get("/api/projects/secret-draft")).status).toBe(200);

    // Owner unpublishes -> immediately hidden from public again
    const unpublishRes = await request(app)
      .patch(`/api/admin/projects/${draftRes.body.project.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ status: "draft" });
    expect(unpublishRes.status).toBe(200);
    expect(unpublishRes.body.project.publishedAt).toBeNull();
    expect((await request(app).get("/api/projects/secret-draft")).status).toBe(404);
  });

  it("associates media metadata safely without leaking storageKey, validates inputs, and cascades media on project deletion", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Invalid project inputs rejected
    const badSlug = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ slug: "Invalid Slug!", title: "Bad", summary: "Summary text here." });
    expect(badSlug.status).toBe(400);

    const badUrl = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "bad-url",
        title: "Bad URL",
        summary: "Summary text here.",
        repoUrl: "javascript:alert(1)",
      });
    expect(badUrl.status).toBe(400);

    // Create published project
    const created = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "media-demo",
        title: "Media Demo Project",
        summary: "Demonstrates public media metadata exposure without leaking storage keys.",
        status: "published",
      });
    const projectId = created.body.project.id as string;

    // Seed media metadata rows directly in PostgreSQL (actual upload belongs to T4.5)
    const [img1, vid1, cv1] = await handle.db
      .insert(mediaAssets)
      .values([
        {
          kind: "image",
          storageKey: "private/internal-uuid-1.png",
          originalFilename: "architecture.png",
          mimeType: "image/png",
          sizeBytes: 120_000,
          altText: "System architecture diagram",
          caption: "High-level architecture",
        },
        {
          kind: "video",
          storageKey: "private/internal-uuid-2.mp4",
          originalFilename: "walkthrough.mp4",
          mimeType: "video/mp4",
          sizeBytes: 2_500_000,
          altText: "Demo clip",
        },
        {
          kind: "cv",
          storageKey: "private/cv-uuid.pdf",
          originalFilename: "resume.pdf",
          mimeType: "application/pdf",
          sizeBytes: 90_000,
        },
      ])
      .returning();

    // Attaching a CV asset to a project is rejected
    const attachCv = await request(app)
      .put(`/api/admin/projects/${projectId}/media`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ mediaIds: [cv1!.id] });
    expect(attachCv.status).toBe(400);
    expect(attachCv.body.error.code).toBe("INVALID_MEDIA_KIND");

    // Associate video first, then image (custom display order)
    const assoc = await request(app)
      .put(`/api/admin/projects/${projectId}/media`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ mediaIds: [vid1!.id, img1!.id] });
    expect(assoc.status).toBe(200);
    expect(assoc.body.project.media.map((m: { id: string }) => m.id)).toEqual([vid1!.id, img1!.id]);

    // Public project detail returns ordered public media metadata and NEVER leaks storageKey
    const pubDetail = await request(app).get("/api/projects/media-demo");
    expect(pubDetail.status).toBe(200);
    expect(pubDetail.body.project.media).toHaveLength(2);
    expect(pubDetail.body.project.media[0].originalFilename).toBe("walkthrough.mp4");
    expect(pubDetail.body.project.media[1].originalFilename).toBe("architecture.png");
    expect(JSON.stringify(pubDetail.body)).not.toContain("storageKey");
    expect(JSON.stringify(pubDetail.body)).not.toContain("private/internal-uuid");

    // Deleting project removes it and cascades its associated media_assets rows via FK
    const delRes = await request(app)
      .delete(`/api/admin/projects/${projectId}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken);
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ ok: true, id: projectId });

    const remainingProjectMedia = await handle.db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.projectId, projectId));
    expect(remainingProjectMedia).toHaveLength(0);

    // Unrelated CV asset remains intact
    const cvStillExists = await handle.db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, cv1!.id));
    expect(cvStillExists).toHaveLength(1);
  });

  it("blocks deleting a project with an active OG image (409 MEDIA_IN_USE) and deletes physical media files on project deletion (BUG-002)", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "portfolio-proj-delete-"));
    try {
      const storage = new LocalMediaStorageService(tempDir);
      await storage.ensureDirectories();

      const app = createApp(config, {
        db: handle.db,
        passwordService,
        totpService,
        recoveryCodesService,
        sessionService,
        mediaStorage: storage,
      });
      const auth = await loginOwner(app);

      // Create project and attach real PNG + MP4 files in temp storage
      const created = await request(app)
        .post("/api/admin/projects")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .send({
          slug: "cleanup-project",
          title: "Cleanup Project",
          summary: "Project used to verify physical media cleanup on delete.",
          status: "published",
        });
      expect(created.status).toBe(201);
      const projectId = created.body.project.id as string;

      const pngUpload = await request(app)
        .post("/api/admin/media/upload")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .field("projectId", projectId)
        .field("altText", "Project screenshot")
        .attach("file", makePngFixture(64), {
          filename: "shot.png",
          contentType: "image/png",
        });
      expect(pngUpload.status).toBe(201);
      const pngId = pngUpload.body.media.id as string;

      const mp4Upload = await request(app)
        .post("/api/admin/media/upload")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .field("projectId", projectId)
        .attach("file", makeMp4Fixture(512), {
          filename: "clip.mp4",
          contentType: "video/mp4",
        });
      expect(mp4Upload.status).toBe(201);
      const mp4Id = mp4Upload.body.media.id as string;

      // Upload an unrelated unassigned PNG that must survive project deletion
      const unrelatedUpload = await request(app)
        .post("/api/admin/media/upload")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .attach("file", makePngFixture(32), {
          filename: "keep.png",
          contentType: "image/png",
        });
      expect(unrelatedUpload.status).toBe(201);
      const unrelatedId = unrelatedUpload.body.media.id as string;

      const dbRows = await handle.db
        .select({ id: mediaAssets.id, storageKey: mediaAssets.storageKey })
        .from(mediaAssets);
      const keyById = new Map(dbRows.map((row) => [row.id, row.storageKey]));
      const pngPath = path.join(tempDir, keyById.get(pngId)!);
      const mp4Path = path.join(tempDir, keyById.get(mp4Id)!);
      const unrelatedPath = path.join(tempDir, keyById.get(unrelatedId)!);

      // Confirm files exist on disk before deletion
      await expect(fs.access(pngPath)).resolves.toBeUndefined();
      await expect(fs.access(mp4Path)).resolves.toBeUndefined();
      await expect(fs.access(unrelatedPath)).resolves.toBeUndefined();

      // Assign project's PNG as site_profile.og_image_media_id
      const profileRes = await request(app)
        .put("/api/admin/profile")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .send({
          fullName: "Cleanup Owner",
          headline: "Engineer",
          shortSummary: "Verifying MEDIA_IN_USE guard.",
          contactEmail: "owner@example.com",
          ogImageMediaId: pngId,
        });
      expect(profileRes.status).toBe(200);

      // Deletion MUST be blocked with 409 MEDIA_IN_USE and keep DB rows + physical files intact
      const blockedDelete = await request(app)
        .delete(`/api/admin/projects/${projectId}`)
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken);
      expect(blockedDelete.status).toBe(409);
      expect(blockedDelete.body.error.code).toBe("MEDIA_IN_USE");
      await expect(fs.access(pngPath)).resolves.toBeUndefined();
      await expect(fs.access(mp4Path)).resolves.toBeUndefined();
      expect(
        await handle.db.select().from(projects).where(eq(projects.id, projectId)),
      ).toHaveLength(1);

      // Clear OG image reference -> project deletion now succeeds and removes physical files
      const clearOg = await request(app)
        .patch("/api/admin/seo")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .send({ ogImageMediaId: null });
      expect(clearOg.status).toBe(200);

      const delRes = await request(app)
        .delete(`/api/admin/projects/${projectId}`)
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken);
      expect(delRes.status).toBe(200);

      expect(
        await handle.db.select().from(mediaAssets).where(eq(mediaAssets.projectId, projectId)),
      ).toHaveLength(0);
      await expect(fs.access(pngPath)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(fs.access(mp4Path)).rejects.toMatchObject({ code: "ENOENT" });

      // Unrelated media file and DB row remain completely untouched
      await expect(fs.access(unrelatedPath)).resolves.toBeUndefined();
      expect(
        await handle.db.select().from(mediaAssets).where(eq(mediaAssets.id, unrelatedId)),
      ).toHaveLength(1);
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});

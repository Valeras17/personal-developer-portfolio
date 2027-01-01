import crypto from "node:crypto";
import { sql } from "drizzle-orm";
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
  runMigrations,
  sessions,
  siteProfile,
  skills,
} from "../../db/index.js";
import {
  bootstrapOwner,
  PasswordService,
  PREAUTH_COOKIE_NAME,
  RecoveryCodesService,
  SecretCipherService,
  SessionService,
  TotpService,
} from "../auth/index.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

const TEST_TOTP_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_CSRF_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_OWNER_PASSWORD = "ContentApi!Owner#Password2026";

function extractCookie(headers: Record<string, unknown>, name: string): string {
  const raw = headers["set-cookie"];
  const list = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
  const found = list.find((item) => item.startsWith(`${name}=`));
  if (!found) return "";
  return (found.split(";")[0] ?? "").slice(name.length + 1);
}

describeDb("Content API: Profile, About, SEO & Skills (Supertest + PostgreSQL 18)", () => {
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
    await handle.db.delete(skills);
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
        username: "content_owner",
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
      owner,
      cookie: `portfolio_session=${sessionToken}`,
      csrfToken: csrfRes.body.csrfToken as string,
    };
  }

  it("handles uninitialized profile/about/seo gracefully and enforces Owner auth + CSRF on mutations", async () => {
    const app = makeApp();

    // Uninitialized public reads
    const pubProfile = await request(app).get("/api/profile");
    expect(pubProfile.status).toBe(200);
    expect(pubProfile.body).toEqual({ initialized: false, profile: null });

    const pubAbout = await request(app).get("/api/about");
    expect(pubAbout.status).toBe(200);
    expect(pubAbout.body).toEqual({ initialized: false, about: null });

    const pubSeo = await request(app).get("/api/seo");
    expect(pubSeo.status).toBe(200);
    expect(pubSeo.body.seo.canonicalBaseUrl).toBe("https://portfolio.example.dev");
    expect(pubSeo.body.seo.title).toBeTruthy();

    // Unauthenticated admin access rejected
    expect((await request(app).get("/api/admin/profile")).status).toBe(401);
    expect((await request(app).put("/api/admin/profile").send({})).status).toBe(401);
    expect((await request(app).patch("/api/admin/seo").send({})).status).toBe(401);

    const auth = await loginOwner(app);

    // Pre-auth cookie cannot access admin profile
    const step1 = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
    });
    const preAuth = extractCookie(step1.headers, PREAUTH_COOKIE_NAME);
    expect(
      (
        await request(app)
          .get("/api/admin/profile")
          .set("Cookie", `${PREAUTH_COOKIE_NAME}=${preAuth}`)
      ).status,
    ).toBe(401);

    // Missing CSRF rejected on PUT /api/admin/profile
    const noCsrf = await request(app).put("/api/admin/profile").set("Cookie", auth.cookie).send({
      fullName: "Valera Engineer",
      headline: "Full-Stack Developer",
      shortSummary: "Builds resilient web systems.",
      contactEmail: "valera@example.com",
    });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe("CSRF_INVALID");
  });

  it("supports Owner profile upsert/patch, enforces singleton & strict validation, and hides internal fields publicly", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Unknown / mass-assignment field rejected
    const massAssign = await request(app)
      .put("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        fullName: "Valera Engineer",
        headline: "Full-Stack Developer",
        shortSummary: "Builds resilient web systems.",
        contactEmail: "valera@example.com",
        singletonKey: "hacked",
      });
    expect(massAssign.status).toBe(400);
    expect(massAssign.body.error.code).toBe("VALIDATION_ERROR");

    // Valid initial upsert
    const createRes = await request(app)
      .put("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        fullName: "Valera Engineer",
        headline: "Full-Stack TypeScript Engineer",
        shortSummary: "Designs and ships dependable web applications.",
        aboutContent: "Experienced across React, Next.js, Express, and PostgreSQL.",
        location: "Tel Aviv",
        availabilityText: "Open to full-stack engineering roles",
        contactEmail: "Valera@Example.com",
        socialLinks: {
          github: "https://github.com/Valeras17",
          linkedin: "https://linkedin.com/in/valera-dev",
        },
        seoTitle: "Valera Engineer | Full-Stack Developer",
        seoDescription: "Portfolio featuring full-stack TypeScript and PostgreSQL systems.",
      });

    expect(createRes.status).toBe(200);
    expect(createRes.body.profile.contactEmail).toBe("valera@example.com");

    // Second PUT updates existing singleton row rather than creating a duplicate
    const upsertAgain = await request(app)
      .put("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        fullName: "Valera Engineer",
        headline: "Senior Full-Stack Engineer",
        shortSummary: "Designs and ships dependable web applications.",
        contactEmail: "valera@example.com",
      });
    expect(upsertAgain.status).toBe(200);
    expect(upsertAgain.body.profile.headline).toBe("Senior Full-Stack Engineer");
    // Omitted fields preserved on upsert
    expect(upsertAgain.body.profile.aboutContent).toContain("PostgreSQL");
    expect(await handle.db.select().from(siteProfile)).toHaveLength(1);

    // Partial PATCH preserves omitted fields
    const patchRes = await request(app)
      .patch("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ location: "Remote / Europe" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.profile.location).toBe("Remote / Europe");
    expect(patchRes.body.profile.headline).toBe("Senior Full-Stack Engineer");

    // Public GET /api/profile & /api/about omit internal DB properties
    const pubProfile = await request(app).get("/api/profile");
    expect(pubProfile.status).toBe(200);
    expect(pubProfile.body.initialized).toBe(true);
    expect(pubProfile.body.profile.fullName).toBe("Valera Engineer");
    expect(pubProfile.body.profile.location).toBe("Remote / Europe");
    expect(pubProfile.body.profile.seo.canonicalBaseUrl).toBe("https://portfolio.example.dev");
    expect("singletonKey" in pubProfile.body.profile).toBe(false);
    expect("id" in pubProfile.body.profile).toBe(false);

    const pubAbout = await request(app).get("/api/about");
    expect(pubAbout.status).toBe(200);
    expect(pubAbout.body.about.aboutContent).toContain("PostgreSQL");
    expect("singletonKey" in pubAbout.body.about).toBe(false);

    // Admin SEO update & validation
    const badSeoUrl = await request(app)
      .patch("/api/admin/seo")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ socialLinks: { website: "javascript:alert(1)" } });
    expect(badSeoUrl.status).toBe(400);

    const badSeoHtml = await request(app)
      .patch("/api/admin/seo")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ seoTitle: "<script>alert(1)</script>" });
    expect(badSeoHtml.status).toBe(400);

    const badSeoLen = await request(app)
      .patch("/api/admin/seo")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ seoDescription: "A".repeat(350) });
    expect(badSeoLen.status).toBe(400);

    const badOgRef = await request(app)
      .patch("/api/admin/seo")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ ogImageMediaId: crypto.randomUUID() });
    expect(badOgRef.status).toBe(400);
    expect(badOgRef.body.error.code).toBe("INVALID_MEDIA_REFERENCE");

    const goodSeo = await request(app)
      .patch("/api/admin/seo")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        seoTitle: "Valera | Full-Stack Engineering Portfolio",
        seoDescription: "Production Next.js, Express, and PostgreSQL engineering work.",
      });
    expect(goodSeo.status).toBe(200);
    expect(goodSeo.body.seo.seoTitle).toBe("Valera | Full-Stack Engineering Portfolio");

    const pubSeoAfter = await request(app).get("/api/seo");
    expect(pubSeoAfter.status).toBe(200);
    expect(pubSeoAfter.body.seo.title).toBe("Valera | Full-Stack Engineering Portfolio");
  });

  it("supports Skills CRUD, deterministic category/sort ordering, duplicate rejection, and auth/CSRF protection", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Unauthenticated & missing CSRF rejected
    expect(
      (await request(app).post("/api/admin/skills").send({ category: "Backend", name: "Node.js" }))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/admin/skills")
          .set("Cookie", auth.cookie)
          .send({ category: "Backend", name: "Node.js" })
      ).status,
    ).toBe(403);

    // Negative sortOrder rejected
    const badOrder = await request(app)
      .post("/api/admin/skills")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ category: "Backend", name: "Node.js", sortOrder: -1 });
    expect(badOrder.status).toBe(400);

    // Create skills
    const s1 = await request(app)
      .post("/api/admin/skills")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ category: "Backend", name: "Express 5", proficiency: "Advanced", sortOrder: 2 });
    const s2 = await request(app)
      .post("/api/admin/skills")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ category: "Backend", name: "PostgreSQL", proficiency: "Advanced", sortOrder: 1 });
    const s3 = await request(app)
      .post("/api/admin/skills")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ category: "Frontend", name: "Next.js", proficiency: "Advanced", sortOrder: 0 });

    expect(s1.status).toBe(201);
    expect(s2.status).toBe(201);
    expect(s3.status).toBe(201);

    // Duplicate (category, name) -> 409 DUPLICATE_SKILL
    const dup = await request(app)
      .post("/api/admin/skills")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ category: "Backend", name: "PostgreSQL", sortOrder: 5 });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("DUPLICATE_SKILL");

    // Public deterministic ordering: category ASC, sortOrder ASC
    const pubSkills = await request(app).get("/api/skills");
    expect(pubSkills.status).toBe(200);
    expect(pubSkills.body.skills.map((s: { name: string }) => s.name)).toEqual([
      "PostgreSQL",
      "Express 5",
      "Next.js",
    ]);
    expect(pubSkills.body.categories).toHaveLength(2);
    expect(pubSkills.body.categories[0].category).toBe("Backend");

    // Reorder skills transactionally
    const reorder = await request(app)
      .put("/api/admin/skills/reorder")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        items: [
          { id: s1.body.skill.id, sortOrder: 0 },
          { id: s2.body.skill.id, sortOrder: 5 },
        ],
      });
    expect(reorder.status).toBe(200);
    expect(reorder.body.skills.map((s: { name: string }) => s.name)).toEqual([
      "Express 5",
      "PostgreSQL",
      "Next.js",
    ]);

    // Update skill
    const upd = await request(app)
      .patch(`/api/admin/skills/${s3.body.skill.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ proficiency: "Expert" });
    expect(upd.status).toBe(200);
    expect(upd.body.skill.proficiency).toBe("Expert");

    // Delete skill
    const del = await request(app)
      .delete(`/api/admin/skills/${s2.body.skill.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken);
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ ok: true, id: s2.body.skill.id });

    // Owner skills listing reflects deletion
    const adminList = await request(app).get("/api/admin/skills").set("Cookie", auth.cookie);
    expect(adminList.status).toBe(200);
    expect(adminList.body.skills).toHaveLength(2);
  });

  it("enforces server-side media kind validation for ogImageMediaId and activeCvMediaId (BUG-003)", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    const [imgAsset, videoAsset, docAsset, cvAsset] = await handle.db
      .insert(mediaAssets)
      .values([
        {
          kind: "image",
          storageKey: "image/11111111-1111-4111-8111-111111111111.png",
          originalFilename: "og.png",
          mimeType: "image/png",
          sizeBytes: 1000,
        },
        {
          kind: "video",
          storageKey: "video/22222222-2222-4222-8222-222222222222.mp4",
          originalFilename: "demo.mp4",
          mimeType: "video/mp4",
          sizeBytes: 5000,
        },
        {
          kind: "document",
          storageKey: "document/33333333-3333-4333-8333-333333333333.pdf",
          originalFilename: "deck.pdf",
          mimeType: "application/pdf",
          sizeBytes: 2000,
        },
        {
          kind: "cv",
          storageKey: "cv/44444444-4444-4444-8444-444444444444.pdf",
          originalFilename: "resume.pdf",
          mimeType: "application/pdf",
          sizeBytes: 3000,
        },
      ])
      .returning();

    const baseProfile = {
      fullName: "Valera Engineer",
      headline: "Full-Stack Developer",
      shortSummary: "Builds dependable web applications.",
      contactEmail: "valera@example.com",
    };

    // PUT /api/admin/profile rejects non-image OG and non-cv active CV
    for (const wrongOg of [videoAsset!, docAsset!, cvAsset!]) {
      const res = await request(app)
        .put("/api/admin/profile")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .send({ ...baseProfile, ogImageMediaId: wrongOg.id });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_MEDIA_KIND");
    }

    for (const wrongCv of [imgAsset!, videoAsset!, docAsset!]) {
      const res = await request(app)
        .put("/api/admin/profile")
        .set("Cookie", auth.cookie)
        .set("X-CSRF-Token", auth.csrfToken)
        .send({ ...baseProfile, activeCvMediaId: wrongCv.id });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_MEDIA_KIND");
    }

    // Valid matching kinds succeed on PUT
    const okPut = await request(app)
      .put("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        ...baseProfile,
        ogImageMediaId: imgAsset!.id,
        activeCvMediaId: cvAsset!.id,
      });
    expect(okPut.status).toBe(200);
    expect(okPut.body.profile.ogImageMediaId).toBe(imgAsset!.id);
    expect(okPut.body.profile.activeCvMediaId).toBe(cvAsset!.id);

    // PATCH /api/admin/profile rejects mismatched kinds
    const badPatchOg = await request(app)
      .patch("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ ogImageMediaId: cvAsset!.id });
    expect(badPatchOg.status).toBe(400);
    expect(badPatchOg.body.error.code).toBe("INVALID_MEDIA_KIND");

    const badPatchCv = await request(app)
      .patch("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ activeCvMediaId: docAsset!.id });
    expect(badPatchCv.status).toBe(400);
    expect(badPatchCv.body.error.code).toBe("INVALID_MEDIA_KIND");

    // PATCH /api/admin/seo rejects non-image OG and accepts image or null
    const badSeoOg = await request(app)
      .patch("/api/admin/seo")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ ogImageMediaId: videoAsset!.id });
    expect(badSeoOg.status).toBe(400);
    expect(badSeoOg.body.error.code).toBe("INVALID_MEDIA_KIND");

    const clearRes = await request(app)
      .patch("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ ogImageMediaId: null, activeCvMediaId: null });
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.profile.ogImageMediaId).toBeNull();
    expect(clearRes.body.profile.activeCvMediaId).toBeNull();
  });
});

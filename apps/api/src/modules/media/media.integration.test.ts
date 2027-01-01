import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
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
import { LocalMediaStorageService, MediaService } from "./index.js";
import {
  makeMp4Fixture,
  makePdfFixture,
  makePngFixture,
  makeWebmFixture,
} from "./media.fixtures.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

const TEST_TOTP_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_CSRF_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_OWNER_PASSWORD = "MediaApi!Owner#Password2026";

function extractCookie(headers: Record<string, unknown>, name: string): string {
  const raw = headers["set-cookie"];
  const list = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
  const found = list.find((item) => item.startsWith(`${name}=`));
  if (!found) return "";
  return (found.split(";")[0] ?? "").slice(name.length + 1);
}

async function listFilesRecursive(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await listFilesRecursive(full)));
      } else {
        files.push(full);
      }
    }
    return files;
  } catch {
    return [];
  }
}

describeDb("Media Storage, Uploads, CV & HTTP Range Delivery (Supertest + PostgreSQL 18)", () => {
  let handle: DatabaseHandle;
  let storageRoot: string;
  let config: ApiConfig;
  let passwordService: PasswordService;
  let totpService: TotpService;
  let recoveryCodesService: RecoveryCodesService;
  let sessionService: SessionService;
  let mediaStorage: LocalMediaStorageService;
  let mediaService: MediaService;

  beforeAll(async () => {
    storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), "portfolio-media-int-"));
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
      MEDIA_STORAGE_DIR: storageRoot,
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
    mediaStorage = new LocalMediaStorageService(storageRoot);
    mediaService = new MediaService(handle.db, mediaStorage, {
      sizeLimits: {
        image: 4 * 1024, // 4 KB test cap for fast oversized verification
        document: 8 * 1024,
        video: 16 * 1024,
      },
    });
  });

  beforeEach(async () => {
    await handle.db.delete(siteProfile);
    await handle.db.delete(mediaAssets);
    await handle.db.delete(projects);
    await handle.db.delete(sessions);
    await handle.db.delete(ownerRecoveryCodes);
    await handle.db.delete(ownerUsers);

    // Clean isolated media storage directory between tests
    await fs.rm(storageRoot, { recursive: true, force: true });
    await mediaStorage.ensureDirectories();
  });

  afterAll(async () => {
    if (handle) {
      await handle.close();
    }
    if (storageRoot) {
      await fs.rm(storageRoot, { recursive: true, force: true });
    }
  });

  function makeApp() {
    return createApp(config, {
      db: handle.db,
      passwordService,
      totpService,
      recoveryCodesService,
      sessionService,
      mediaStorage,
      mediaService,
    });
  }

  async function loginOwner(app: ReturnType<typeof makeApp>) {
    const owner = await bootstrapOwner(
      handle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: "media_owner",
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

  it("validates uploads strictly (auth, CSRF, magic bytes, MIME/ext mismatch, empty, oversized, path traversal) and leaves zero orphan files", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Unauthenticated & invalid CSRF rejected before file writes
    expect(
      (
        await request(app)
          .post("/api/admin/media/upload")
          .attach("file", makePngFixture(), { filename: "shot.png", contentType: "image/png" })
      ).status,
    ).toBe(401);

    expect(
      (
        await request(app)
          .post("/api/admin/media/upload")
          .set("Cookie", auth.cookie)
          .attach("file", makePngFixture(), { filename: "shot.png", contentType: "image/png" })
      ).status,
    ).toBe(403);

    // MIME mismatch (PNG bytes declared as image/jpeg)
    const mimeMismatch = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", makePngFixture(), { filename: "shot.png", contentType: "image/jpeg" });
    expect(mimeMismatch.status).toBe(400);
    expect(mimeMismatch.body.error.code).toBe("MIME_MISMATCH");

    // Extension mismatch (PNG bytes named shot.jpg)
    const extMismatch = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", makePngFixture(), { filename: "shot.jpg", contentType: "image/png" });
    expect(extMismatch.status).toBe(400);
    expect(extMismatch.body.error.code).toBe("EXTENSION_MISMATCH");

    // Invalid magic bytes (SVG disguised as PNG)
    const fakeSvg = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", Buffer.from("<svg onload='alert(1)'></svg>"), {
        filename: "evil.png",
        contentType: "image/png",
      });
    expect(fakeSvg.status).toBe(400);
    expect(fakeSvg.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");

    // Empty file rejected
    const emptyFile = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", Buffer.alloc(0), { filename: "empty.png", contentType: "image/png" });
    expect(emptyFile.status).toBe(400);
    expect(emptyFile.body.error.code).toBe("EMPTY_FILE");

    // Oversized image (> 4 KB test limit) -> 413
    const oversized = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", makePngFixture(6 * 1024), {
        filename: "huge.png",
        contentType: "image/png",
      });
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe("FILE_TOO_LARGE");

    // Path traversal filename rejected (use direct service check too since supertest normalizes path in multipart headers)
    const tmpTraversal = path.join(mediaStorage.getTempDir(), "trav.tmp");
    await fs.writeFile(tmpTraversal, makePngFixture());
    await expect(
      mediaService.uploadMedia(
        {
          tempFilePath: tmpTraversal,
          originalFilename: "../../etc/passwd.png",
          declaredMimeType: "image/png",
          sizeBytes: 40,
        },
        {},
      ),
    ).rejects.toThrow(/traversal|separator/i);

    // Nonexistent project reference fails cleanly and cleans up temp file
    const badProj = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .field("projectId", crypto.randomUUID())
      .attach("file", makePngFixture(), { filename: "shot.png", contentType: "image/png" });
    expect(badProj.status).toBe(404);
    expect(badProj.body.error.code).toBe("PROJECT_NOT_FOUND");

    // Zero orphan files remain anywhere in storage root or .tmp
    expect(await listFilesRecursive(storageRoot)).toHaveLength(0);
    expect(await handle.db.select().from(mediaAssets)).toHaveLength(0);

    // Database insert failure after file promotion must automatically unlink the newly stored file
    const failingDb = {
      ...handle.db,
      insert: () => {
        throw new Error("Simulated PostgreSQL insert failure");
      },
    } as unknown as typeof handle.db;
    const failingMediaService = new MediaService(failingDb, mediaStorage, {
      sizeLimits: { image: 4 * 1024, document: 8 * 1024, video: 16 * 1024 },
    });
    const tmpDbFail = path.join(mediaStorage.getTempDir(), "dbfail.tmp");
    await fs.writeFile(tmpDbFail, makePngFixture(32));
    await expect(
      failingMediaService.uploadMedia(
        {
          tempFilePath: tmpDbFail,
          originalFilename: "rollback.png",
          declaredMimeType: "image/png",
          sizeBytes: 40,
        },
        {},
      ),
    ).rejects.toThrow(/Simulated PostgreSQL insert failure/);
    expect(await listFilesRecursive(storageRoot)).toHaveLength(0);
  });

  it("uploads image/video/PDF, isolates draft project media publicly, supports Owner metadata edits, and cleans up on DB failure or delete", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Create a draft project
    const draftProj = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "draft-media-proj",
        title: "Draft Media Project",
        summary: "Draft project for media isolation testing.",
        status: "draft",
      });
    const projectId = draftProj.body.project.id as string;

    // Upload PNG image & PDF document to draft project
    const imgBytes = makePngFixture(64);
    const imgUpload = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .field("projectId", projectId)
      .field("altText", "Architecture diagram")
      .attach("file", imgBytes, { filename: "diagram.png", contentType: "image/png" });

    expect(imgUpload.status).toBe(201);
    expect(imgUpload.body.media.kind).toBe("image");
    expect(imgUpload.body.media.mimeType).toBe("image/png");
    expect(imgUpload.body.media.sizeBytes).toBe(imgBytes.length);
    expect(JSON.stringify(imgUpload.body)).not.toContain("storageKey");
    expect(JSON.stringify(imgUpload.body)).not.toContain(storageRoot);

    const imgId = imgUpload.body.media.id as string;

    const pdfBytes = makePdfFixture("System Design Deck");
    const pdfUpload = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .field("projectId", projectId)
      .attach("file", pdfBytes, { filename: "deck.pdf", contentType: "application/pdf" });
    expect(pdfUpload.status).toBe(201);
    expect(pdfUpload.body.media.kind).toBe("document");
    const pdfId = pdfUpload.body.media.id as string;

    // Draft project media is NOT publicly accessible (404 on GET and HEAD)
    expect((await request(app).get(`/media/${imgId}`)).status).toBe(404);
    expect((await request(app).head(`/media/${imgId}`)).status).toBe(404);

    // Authenticated Owner CAN preview draft media (with private no-store cache header)
    const ownerPreview = await request(app).get(`/media/${imgId}`).set("Cookie", auth.cookie);
    expect(ownerPreview.status).toBe(200);
    expect(ownerPreview.headers["cache-control"]).toBe("private, no-store");
    expect(ownerPreview.headers["x-content-type-options"]).toBe("nosniff");

    // Publish project -> media immediately becomes publicly accessible
    await request(app)
      .patch(`/api/admin/projects/${projectId}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ status: "published" });

    const pubImg = await request(app).get(`/media/${imgId}`);
    expect(pubImg.status).toBe(200);
    expect(pubImg.headers["content-type"]).toBe("image/png");
    expect(pubImg.headers["content-length"]).toBe(String(imgBytes.length));
    expect(pubImg.headers["accept-ranges"]).toBe("none");
    expect(pubImg.headers["cache-control"]).toBe("public, max-age=2592000, immutable");
    expect(Buffer.compare(pubImg.body as Buffer, imgBytes)).toBe(0);

    // Non-video ignores Range header and returns full 200 OK
    const pubImgRange = await request(app).get(`/media/${imgId}`).set("Range", "bytes=0-10");
    expect(pubImgRange.status).toBe(200);
    expect(pubImgRange.headers["content-length"]).toBe(String(imgBytes.length));

    // Update alt text & reject forbidden storageKey modification
    const badPatch = await request(app)
      .patch(`/api/admin/media/${imgId}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ storageKey: "image/hacked.png" });
    expect(badPatch.status).toBe(400);

    const goodPatch = await request(app)
      .patch(`/api/admin/media/${imgId}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ altText: "Updated architecture diagram", sortOrder: 2 });
    expect(goodPatch.status).toBe(200);
    expect(goodPatch.body.media.altText).toBe("Updated architecture diagram");

    // Missing physical file returns clean 404 without leaking path
    const [pdfRow] = await handle.db.select().from(mediaAssets).where(eq(mediaAssets.id, pdfId));
    await mediaStorage.deleteFile(pdfRow!.storageKey);
    const missingDiskRes = await request(app).get(`/media/${pdfId}`);
    expect(missingDiskRes.status).toBe(404);
    expect(JSON.stringify(missingDiskRes.body)).not.toContain(storageRoot);

    // Deleting metadata even when physical file is already missing succeeds cleanly
    const delMissing = await request(app)
      .delete(`/api/admin/media/${pdfId}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken);
    expect(delMissing.status).toBe(200);

    // Unauthorized delete rejected; authorized delete removes DB row AND physical file
    expect((await request(app).delete(`/api/admin/media/${imgId}`)).status).toBe(401);
    const delImg = await request(app)
      .delete(`/api/admin/media/${imgId}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken);
    expect(delImg.status).toBe(200);
    expect(await listFilesRecursive(storageRoot)).toHaveLength(0);
  });

  it("manages CV upload, active assignment, active-CV deletion protection, replacement, and failed-replacement safety", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Initialize singleton site profile first
    await request(app)
      .put("/api/admin/profile")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        fullName: "Valera Engineer",
        headline: "Full-Stack Developer",
        shortSummary: "Builds full-stack systems.",
        contactEmail: "owner@portfolio.dev",
      });

    // Upload CV v1
    const cv1Bytes = makePdfFixture("Resume V1");
    const cv1Res = await request(app)
      .post("/api/admin/media/cv")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", cv1Bytes, { filename: "valera-cv-v1.pdf", contentType: "application/pdf" });
    expect(cv1Res.status).toBe(201);
    expect(cv1Res.body.media.kind).toBe("cv");
    expect(cv1Res.body.media.isActiveCv).toBe(true);
    const cv1Id = cv1Res.body.media.id as string;

    // Public delivery of active CV works (inline with PDF viewer-compatible CSP, and ?download=1 attachment)
    const pubCv = await request(app).get(`/media/${cv1Id}`);
    expect(pubCv.status).toBe(200);
    expect(pubCv.headers["content-type"]).toBe("application/pdf");
    expect(pubCv.headers["content-disposition"]).toContain("inline;");
    expect(pubCv.headers["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(pubCv.headers["content-security-policy"]).toContain("object-src 'self'");

    const pubCvDownload = await request(app).get(`/media/${cv1Id}?download=1`);
    expect(pubCvDownload.status).toBe(200);
    expect(pubCvDownload.headers["content-disposition"]).toContain("attachment;");
    expect(pubCvDownload.headers["content-security-policy"]).toContain("object-src 'none'");

    // Active CV cannot be accidentally deleted -> 409 MEDIA_IN_USE
    const delActiveCv = await request(app)
      .delete(`/api/admin/media/${cv1Id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken);
    expect(delActiveCv.status).toBe(409);
    expect(delActiveCv.body.error.code).toBe("MEDIA_IN_USE");

    // Failed CV replacement (PNG instead of PDF) leaves CV v1 active and intact
    const badCv = await request(app)
      .post("/api/admin/media/cv")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", makePngFixture(), { filename: "not-a-cv.png", contentType: "image/png" });
    expect(badCv.status).toBe(400);
    expect(badCv.body.error.code).toBe("KIND_MISMATCH");

    const profileAfterBad = await request(app).get("/api/profile");
    expect(profileAfterBad.body.profile.activeCvMediaId).toBe(cv1Id);

    // Valid CV v2 replacement updates active_cv_media_id while keeping CV v1 in media_assets
    const cv2Bytes = makePdfFixture("Resume V2");
    const cv2Res = await request(app)
      .post("/api/admin/media/cv")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .attach("file", cv2Bytes, { filename: "valera-cv-v2.pdf", contentType: "application/pdf" });
    expect(cv2Res.status).toBe(201);
    const cv2Id = cv2Res.body.media.id as string;

    const profileAfterGood = await request(app).get("/api/profile");
    expect(profileAfterGood.body.profile.activeCvMediaId).toBe(cv2Id);

    // Old CV v1 is still stored as a media asset and can now be deleted explicitly
    const oldCvAdmin = await request(app)
      .get(`/api/admin/media/${cv1Id}`)
      .set("Cookie", auth.cookie);
    expect(oldCvAdmin.status).toBe(200);
    expect(oldCvAdmin.body.media.isActiveCv).toBe(false);

    const delOldCv = await request(app)
      .delete(`/api/admin/media/${cv1Id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken);
    expect(delOldCv.status).toBe(200);
  });

  it("delivers published video with HTTP Range (200, HEAD, 206 boundaries, open-ended, suffix, 416, If-Range, client disconnect)", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    const projRes = await request(app)
      .post("/api/admin/projects")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({
        slug: "video-range-demo",
        title: "Video Range Demo",
        summary: "Tests byte-range streaming for local demo videos.",
        status: "published",
      });
    const projectId = projRes.body.project.id as string;

    // Upload MP4 (528 bytes) and WebM fixtures
    const mp4Bytes = makeMp4Fixture(512);
    const uploadMp4 = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .field("projectId", projectId)
      .attach("file", mp4Bytes, { filename: "demo.mp4", contentType: "video/mp4" });
    expect(uploadMp4.status).toBe(201);
    const videoId = uploadMp4.body.media.id as string;

    const uploadWebm = await request(app)
      .post("/api/admin/media/upload")
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .field("projectId", projectId)
      .attach("file", makeWebmFixture(64), { filename: "clip.webm", contentType: "video/webm" });
    expect(uploadWebm.status).toBe(201);

    const totalSize = mp4Bytes.length;

    // Full 200 OK
    const fullRes = await request(app).get(`/media/${videoId}`);
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers["content-type"]).toBe("video/mp4");
    expect(fullRes.headers["accept-ranges"]).toBe("bytes");
    expect(fullRes.headers["content-length"]).toBe(String(totalSize));
    expect(Buffer.compare(fullRes.body as Buffer, mp4Bytes)).toBe(0);
    const etag = fullRes.headers["etag"] as string;

    // HEAD response
    const headRes = await request(app).head(`/media/${videoId}`);
    expect(headRes.status).toBe(200);
    expect(headRes.headers["accept-ranges"]).toBe("bytes");
    expect(headRes.headers["content-length"]).toBe(String(totalSize));

    // First byte (0-0)
    const firstByte = await request(app).get(`/media/${videoId}`).set("Range", "bytes=0-0");
    expect(firstByte.status).toBe(206);
    expect(firstByte.headers["content-range"]).toBe(`bytes 0-0/${totalSize}`);
    expect(firstByte.headers["content-length"]).toBe("1");
    expect(Buffer.compare(firstByte.body as Buffer, mp4Bytes.subarray(0, 1))).toBe(0);

    // Last byte
    const lastByte = await request(app)
      .get(`/media/${videoId}`)
      .set("Range", `bytes=${totalSize - 1}-${totalSize - 1}`);
    expect(lastByte.status).toBe(206);
    expect(lastByte.headers["content-range"]).toBe(
      `bytes ${totalSize - 1}-${totalSize - 1}/${totalSize}`,
    );
    expect(Buffer.compare(lastByte.body as Buffer, mp4Bytes.subarray(totalSize - 1))).toBe(0);

    // Open-ended range
    const openEnd = await request(app).get(`/media/${videoId}`).set("Range", "bytes=500-");
    expect(openEnd.status).toBe(206);
    expect(openEnd.headers["content-range"]).toBe(`bytes 500-${totalSize - 1}/${totalSize}`);
    expect(Buffer.compare(openEnd.body as Buffer, mp4Bytes.subarray(500))).toBe(0);

    // Suffix range
    const suffix = await request(app).get(`/media/${videoId}`).set("Range", "bytes=-32");
    expect(suffix.status).toBe(206);
    expect(suffix.headers["content-range"]).toBe(
      `bytes ${totalSize - 32}-${totalSize - 1}/${totalSize}`,
    );
    expect(Buffer.compare(suffix.body as Buffer, mp4Bytes.subarray(totalSize - 32))).toBe(0);

    // Range larger than file size clamps end to totalSize - 1
    const clamped = await request(app).get(`/media/${videoId}`).set("Range", "bytes=500-99999");
    expect(clamped.status).toBe(206);
    expect(clamped.headers["content-range"]).toBe(`bytes 500-${totalSize - 1}/${totalSize}`);

    // Unsatisfiable & invalid ranges -> 416 with Content-Range: bytes */totalSize
    const unsatisfiable = await request(app)
      .get(`/media/${videoId}`)
      .set("Range", `bytes=${totalSize}-${totalSize + 10}`);
    expect(unsatisfiable.status).toBe(416);
    expect(unsatisfiable.headers["content-range"]).toBe(`bytes */${totalSize}`);

    const invalidSyntax = await request(app).get(`/media/${videoId}`).set("Range", "bytes=invalid");
    expect(invalidSyntax.status).toBe(416);
    expect(invalidSyntax.headers["content-range"]).toBe(`bytes */${totalSize}`);

    const multiRange = await request(app)
      .get(`/media/${videoId}`)
      .set("Range", "bytes=0-10, 20-30");
    expect(multiRange.status).toBe(416);

    // If-Range: matching ETag -> 206; mismatched ETag -> full 200 OK
    const ifRangeMatch = await request(app)
      .get(`/media/${videoId}`)
      .set("Range", "bytes=0-15")
      .set("If-Range", etag);
    expect(ifRangeMatch.status).toBe(206);

    const ifRangeMismatch = await request(app)
      .get(`/media/${videoId}`)
      .set("Range", "bytes=0-15")
      .set("If-Range", '"stale-etag"');
    expect(ifRangeMismatch.status).toBe(200);
    expect(ifRangeMismatch.headers["content-length"]).toBe(String(totalSize));

    // Client disconnect during streaming cleans up stream without server crash
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;

    try {
      await new Promise<void>((resolve, reject) => {
        const clientReq = http.get(
          {
            host: "127.0.0.1",
            port,
            path: `/media/${videoId}`,
            headers: { Range: "bytes=0-500" },
          },
          (clientRes) => {
            expect(clientRes.statusCode).toBe(206);
            clientRes.once("data", () => {
              // Abruptly disconnect mid-stream
              clientReq.destroy();
              resolve();
            });
          },
        );
        clientReq.on("error", (err: NodeJS.ErrnoException) => {
          if (err.code === "ECONNRESET") {
            resolve();
          } else {
            reject(err);
          }
        });
      });

      // Server remains completely healthy after abrupt client disconnect
      const healthAfterAbort = await request(app).get("/api/health");
      expect(healthAfterAbort.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

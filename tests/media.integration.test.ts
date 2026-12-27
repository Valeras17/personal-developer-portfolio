import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/server/app.js";
import { parseEnv } from "../src/server/config/env.js";
import {
  closeDatabaseClient,
  createDatabaseClient,
  educationEntries,
  primaryCv,
  projectAssets,
  projectPresentations,
  projects,
  refreshTokenSessions,
  runMigrations,
  supportingDocuments,
  userRoles,
  users,
  type DatabaseClient,
  type RoleName,
} from "../src/server/db/index.js";
import { hashPassword, signAccessToken } from "../src/server/modules/auth/index.js";
import {
  deleteProjectAsset,
  PrivateMediaStorage,
  uploadProjectAsset,
} from "../src/server/modules/media/index.js";
import {
  buildMultipartPayload,
  createTestJpeg,
  createTestMp4,
  createTestPdf,
  createTestPng,
  createTestWebm,
} from "./helpers/media-fixtures.js";

const TEST_SITE_URL = "https://portfolio.example.test";
const TEST_JWT_SECRET = "media-integration-test-jwt-secret-key-32-chars-minimum";

function loadTestDatabaseUrl(): string {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fsSync.existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error("TEST_DATABASE_URL must be configured for integration tests");
  }
  return url;
}

describe("Private Media Storage, Validation, Streaming & Viewing Policy (PostgreSQL Integration)", () => {
  const testDbUrl = loadTestDatabaseUrl();
  let client: DatabaseClient;
  let storageRoot: string;

  async function cleanTables(): Promise<void> {
    await client.db.delete(projectAssets);
    await client.db.delete(projectPresentations);
    await client.db.delete(supportingDocuments);
    await client.db.delete(primaryCv);
    await client.db.delete(projects);
    await client.db.delete(educationEntries);
    await client.db.delete(refreshTokenSessions);
    await client.db.delete(userRoles);
    await client.db.delete(users);
  }

  async function createUserAndToken(role: RoleName, email: string): Promise<string> {
    const passwordHash = await hashPassword("MediaTestPassword!2026");
    const [created] = await client.db
      .insert(users)
      .values({
        email,
        displayName: `User ${role}`,
        passwordHash,
        isActive: true,
      })
      .returning({ id: users.id, email: users.email });

    await client.db.insert(userRoles).values({
      userId: created!.id,
      roleName: role,
    });

    const signed = await signAccessToken(
      {
        userId: created!.id,
        email: created!.email,
        roles: [role],
      },
      {
        secret: TEST_JWT_SECRET,
        issuer: "personal-developer-portfolio",
        audience: "personal-developer-portfolio-api",
      }
    );
    return signed.token;
  }

  async function countFilesRecursive(dir: string): Promise<number> {
    let total = 0;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        total += await countFilesRecursive(full);
      } else if (entry.isFile()) {
        total += 1;
      }
    }
    return total;
  }

  beforeAll(async () => {
    client = createDatabaseClient({ connectionString: testDbUrl, max: 8 });
    await runMigrations(client);
    await cleanTables();
    storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), "portfolio-media-int-"));
  });

  afterAll(async () => {
    if (client) {
      await cleanTables();
      await closeDatabaseClient(client);
    }
    if (storageRoot) {
      await fs.rm(storageRoot, { recursive: true, force: true });
    }
  });

  it("enforces OWNER-only authorization, EXIF stripping, Draft/Published isolation, Range video streaming, and view-only/download policy", async () => {
    await cleanTables();
    const runStorageDir = path.join(storageRoot, "main-flow");
    const logLines: string[] = [];
    const logStream = new Writable({
      write(chunk, _enc, cb) {
        logLines.push(chunk.toString("utf8"));
        cb();
      },
    });

    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      MEDIA_STORAGE_DIR: runStorageDir,
      MEDIA_MAX_IMAGE_BYTES: "4096",
      MEDIA_MAX_VIDEO_BYTES: "8192",
      MEDIA_MAX_PDF_BYTES: "8192",
      MEDIA_MAX_TOTAL_BYTES: "100000",
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const ownerToken = await createUserAndToken("OWNER", "owner-media@example.test");
    const viewerToken = await createUserAndToken("VIEWER", "viewer-media@example.test");
    const editorToken = await createUserAndToken("EDITOR", "editor-media@example.test");

    const [draftProject] = await client.db
      .insert(projects)
      .values({
        slug: "orbital-engine",
        title: "Orbital Engine",
        summary: "Space portfolio demo project",
        description: "Detailed writeup",
        publicationStatus: "draft",
      })
      .returning();

    const [draftEdu] = await client.db
      .insert(educationEntries)
      .values({
        entryType: "degree",
        title: "BSc Computer Science",
        institution: "Technical University",
        publicationStatus: "draft",
      })
      .returning();

    const app = await buildApp({
      env,
      enableWeb: false,
      dbClient: client,
      logStream,
    });

    try {
      // 1. Auth & RBAC checks aligned with confirmed v1 matrix:
      // - Unauthenticated: 401
      // - VIEWER: read-only (403 on upload/delete, 200 on admin preview)
      // - EDITOR: upload/manage media allowed (201), delete forbidden (403)
      const unauthUpload = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
      });
      expect(unauthUpload.statusCode).toBe(401);

      const pngBytes = createTestPng({
        width: 10,
        height: 8,
        exifPayload: "SECRET_CAMERA_GPS_EXIF_DATA",
        textPayload: "SECRET_AUTHOR_TEXT",
      });
      const viewerMultipart = buildMultipartPayload({
        fields: { projectId: draftProject!.id, kind: "image" },
        files: [{ filename: "shot.png", contentType: "image/png", content: pngBytes }],
      });
      const viewerRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...viewerMultipart.headers, authorization: `Bearer ${viewerToken}` },
        payload: viewerMultipart.payload,
      });
      expect(viewerRes.statusCode).toBe(403);

      // EDITOR can upload media (201), but CANNOT delete media (403); OWNER cleans up.
      const editorRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...viewerMultipart.headers, authorization: `Bearer ${editorToken}` },
        payload: viewerMultipart.payload,
      });
      expect(editorRes.statusCode).toBe(201);
      const editorAssetId = editorRes.json<{ asset: { id: string } }>().asset.id;

      const editorDelRes = await app.inject({
        method: "DELETE",
        url: `/api/admin/media/project-assets/${editorAssetId}`,
        headers: { authorization: `Bearer ${editorToken}` },
      });
      expect(editorDelRes.statusCode).toBe(403);

      const ownerCleanupRes = await app.inject({
        method: "DELETE",
        url: `/api/admin/media/project-assets/${editorAssetId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(ownerCleanupRes.statusCode).toBe(200);

      // 2. OWNER uploads PNG with EXIF + traversal filename -> 201, sanitized filename, stripped EXIF, no storageKey leaked.
      const imgMultipart = buildMultipartPayload({
        fields: {
          projectId: draftProject!.id,
          kind: "image",
          title: "Hero Screenshot",
          altText: "Orbital UI",
          isCover: "true",
        },
        files: [
          {
            filename: "../../../secret/hero.png",
            contentType: "image/png",
            content: pngBytes,
          },
        ],
      });
      const uploadImgRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...imgMultipart.headers, authorization: `Bearer ${ownerToken}` },
        payload: imgMultipart.payload,
      });
      expect(uploadImgRes.statusCode).toBe(201);
      const uploadedAsset = uploadImgRes.json<{ asset: Record<string, unknown> }>().asset;
      expect(uploadedAsset.storageKey).toBeUndefined();
      expect(uploadedAsset.originalFilename).toBe("hero.png");
      expect(uploadedAsset.width).toBe(10);
      expect(uploadedAsset.height).toBe(8);
      expect(uploadedAsset.isCover).toBe(true);
      const assetId = uploadedAsset.id as string;

      // Verify stored file on disk has randomized UUID name and zero EXIF bytes.
      const [dbAsset] = await client.db
        .select()
        .from(projectAssets)
        .where(eq(projectAssets.id, assetId));
      expect(dbAsset?.storageKey).toMatch(/^project-assets\/[0-9a-f-]{36}\.png$/u);
      const storedDiskBytes = await fs.readFile(path.join(runStorageDir, dbAsset!.storageKey));
      expect(storedDiskBytes.toString("latin1")).not.toContain("SECRET_CAMERA_GPS_EXIF_DATA");
      expect(storedDiskBytes.toString("latin1")).not.toContain("SECRET_AUTHOR_TEXT");

      // 3. Draft isolation / IDOR prevention: public route returns 404 for Draft asset, same as nonexistent UUID.
      const publicDraftRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${assetId}`,
      });
      expect(publicDraftRes.statusCode).toBe(404);

      const missingUuidRes = await app.inject({
        method: "GET",
        url: "/api/media/project-assets/00000000-0000-4000-8000-000000000099",
      });
      expect(missingUuidRes.statusCode).toBe(404);

      const malformedIdRes = await app.inject({
        method: "GET",
        url: "/api/media/project-assets/not-a-uuid",
      });
      expect(malformedIdRes.statusCode).toBe(400);

      // Authenticated VIEWER (read-only) and OWNER can preview Draft asset with no-store + noindex;
      // unauthenticated access to admin preview is blocked (401).
      expect(
        (await app.inject({ method: "GET", url: `/api/admin/media/project-assets/${assetId}` }))
          .statusCode
      ).toBe(401);

      const viewerPreviewRes = await app.inject({
        method: "GET",
        url: `/api/admin/media/project-assets/${assetId}`,
        headers: { authorization: `Bearer ${viewerToken}` },
      });
      expect(viewerPreviewRes.statusCode).toBe(200);
      expect(viewerPreviewRes.headers["cache-control"]).toBe("private, no-store");
      expect(viewerPreviewRes.headers["x-robots-tag"]).toBe("noindex, nofollow");

      const ownerPreviewRes = await app.inject({
        method: "GET",
        url: `/api/admin/media/project-assets/${assetId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(ownerPreviewRes.statusCode).toBe(200);
      expect(ownerPreviewRes.headers["cache-control"]).toBe("private, no-store");
      expect(ownerPreviewRes.headers["x-robots-tag"]).toBe("noindex, nofollow");
      expect(ownerPreviewRes.headers["content-disposition"]).toContain("inline");
      expect(ownerPreviewRes.headers["x-content-type-options"]).toBe("nosniff");
      expect(ownerPreviewRes.rawPayload.equals(storedDiskBytes)).toBe(true);

      // 4. Upload short MP4 video asset and test HTTP Range streaming (206 / 416) after publishing project.
      const mp4Bytes = createTestMp4(120);
      const videoMultipart = buildMultipartPayload({
        fields: { projectId: draftProject!.id, kind: "video", durationSeconds: "12" },
        files: [{ filename: "demo.mp4", contentType: "video/mp4", content: mp4Bytes }],
      });
      const uploadVideoRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...videoMultipart.headers, authorization: `Bearer ${ownerToken}` },
        payload: videoMultipart.payload,
      });
      expect(uploadVideoRes.statusCode).toBe(201);
      const videoId = uploadVideoRes.json<{ asset: { id: string } }>().asset.id;

      // Also upload a valid WebM video to verify WebM format support.
      const webmMultipart = buildMultipartPayload({
        fields: { projectId: draftProject!.id, kind: "video" },
        files: [{ filename: "loop.webm", contentType: "video/webm", content: createTestWebm(48) }],
      });
      const uploadWebmRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...webmMultipart.headers, authorization: `Bearer ${ownerToken}` },
        payload: webmMultipart.payload,
      });
      expect(uploadWebmRes.statusCode).toBe(201);

      // Publish the project so public streaming endpoints now serve its media.
      await client.db
        .update(projects)
        .set({ publicationStatus: "published", publishedAt: new Date() })
        .where(eq(projects.id, draftProject!.id));

      // Public image view succeeds with strict security headers and Accept-Ranges: none.
      const publicImgRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${assetId}`,
      });
      expect(publicImgRes.statusCode).toBe(200);
      expect(publicImgRes.headers["content-type"]).toBe("image/png");
      expect(publicImgRes.headers["accept-ranges"]).toBe("none");
      expect(publicImgRes.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
      expect(publicImgRes.headers["content-disposition"]).toContain("inline");

      // Public video full request declares Accept-Ranges: bytes; HEAD returns headers cleanly.
      const headVideoRes = await app.inject({
        method: "HEAD",
        url: `/api/media/project-assets/${videoId}`,
      });
      expect(headVideoRes.statusCode).toBe(200);
      expect(headVideoRes.headers["accept-ranges"]).toBe("bytes");
      expect(headVideoRes.headers["content-length"]).toBe(String(mp4Bytes.length));

      const fullVideoRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${videoId}`,
      });
      expect(fullVideoRes.statusCode).toBe(200);
      expect(fullVideoRes.headers["content-type"]).toBe("video/mp4");
      expect(fullVideoRes.headers["accept-ranges"]).toBe("bytes");
      expect(fullVideoRes.rawPayload.equals(mp4Bytes)).toBe(true);

      // Valid byte range request -> 206 Partial Content with exact byte slice.
      const rangeRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${videoId}`,
        headers: { range: "bytes=0-15" },
      });
      expect(rangeRes.statusCode).toBe(206);
      expect(rangeRes.headers["content-range"]).toBe(`bytes 0-15/${mp4Bytes.length}`);
      expect(rangeRes.headers["content-length"]).toBe("16");
      expect(rangeRes.rawPayload.equals(mp4Bytes.subarray(0, 16))).toBe(true);

      // Open-ended byte range -> 206.
      const openRangeRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${videoId}`,
        headers: { range: "bytes=100-" },
      });
      expect(openRangeRes.statusCode).toBe(206);
      expect(openRangeRes.headers["content-range"]).toBe(
        `bytes 100-${mp4Bytes.length - 1}/${mp4Bytes.length}`
      );
      expect(openRangeRes.rawPayload.equals(mp4Bytes.subarray(100))).toBe(true);

      // Suffix byte range -> 206 last 10 bytes.
      const suffixRangeRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${videoId}`,
        headers: { range: "bytes=-10" },
      });
      expect(suffixRangeRes.statusCode).toBe(206);
      expect(suffixRangeRes.headers["content-range"]).toBe(
        `bytes ${mp4Bytes.length - 10}-${mp4Bytes.length - 1}/${mp4Bytes.length}`
      );
      expect(suffixRangeRes.rawPayload.equals(mp4Bytes.subarray(mp4Bytes.length - 10))).toBe(true);

      // Unsatisfiable range -> 416.
      const badRangeRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${videoId}`,
        headers: { range: "bytes=999999-" },
      });
      expect(badRangeRes.statusCode).toBe(416);
      expect(badRangeRes.headers["content-range"]).toBe(`bytes */${mp4Bytes.length}`);

      // Malformed range -> 416.
      const malformedRangeRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${videoId}`,
        headers: { range: "bytes=abc-def" },
      });
      expect(malformedRangeRes.statusCode).toBe(416);

      // Multi-range rejected cleanly with 416 to avoid multipart-byteranges amplification.
      const multiRangeRes = await app.inject({
        method: "GET",
        url: `/api/media/project-assets/${videoId}`,
        headers: { range: "bytes=0-5, 20-25" },
      });
      expect(multiRangeRes.statusCode).toBe(416);

      // 5. Project Presentation PDF view-only default + per-presentation allowDownload toggle (ADR 0002 / Q16).
      const pdfBytes = createTestPdf({ bodyText: "Architecture Slides" });
      const presMultipart = buildMultipartPayload({
        fields: { projectId: draftProject!.id, title: "System Architecture Deck" },
        files: [{ filename: "architecture.pdf", contentType: "application/pdf", content: pdfBytes }],
      });
      const uploadPresRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-presentations",
        headers: { ...presMultipart.headers, authorization: `Bearer ${ownerToken}` },
        payload: presMultipart.payload,
      });
      expect(uploadPresRes.statusCode).toBe(201);
      const pres = uploadPresRes.json<{ presentation: { id: string; allowDownload: boolean } }>()
        .presentation;
      expect(pres.allowDownload).toBe(false);

      // Inline view succeeds with PDF CSP; download endpoint returns 403 when allowDownload=false.
      const inlinePresRes = await app.inject({
        method: "GET",
        url: `/api/media/project-presentations/${pres.id}`,
      });
      expect(inlinePresRes.statusCode).toBe(200);
      expect(inlinePresRes.headers["content-type"]).toBe("application/pdf");
      expect(inlinePresRes.headers["content-disposition"]).toContain("inline");
      expect(inlinePresRes.headers["content-security-policy"]).toBe(
        "default-src 'none'; frame-ancestors 'self'; object-src 'self'"
      );

      const blockedDownloadRes = await app.inject({
        method: "GET",
        url: `/api/media/project-presentations/${pres.id}/download`,
      });
      expect(blockedDownloadRes.statusCode).toBe(403);

      // Enable allowDownload via OWNER PATCH -> download now returns 200 attachment + no-store.
      const enableDownloadRes = await app.inject({
        method: "PATCH",
        url: `/api/admin/media/project-presentations/${pres.id}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { allowDownload: true },
      });
      expect(enableDownloadRes.statusCode).toBe(200);
      expect(
        enableDownloadRes.json<{ presentation: { allowDownload: boolean } }>().presentation
          .allowDownload
      ).toBe(true);

      const allowedDownloadRes = await app.inject({
        method: "GET",
        url: `/api/media/project-presentations/${pres.id}/download`,
      });
      expect(allowedDownloadRes.statusCode).toBe(200);
      expect(allowedDownloadRes.headers["content-disposition"]).toContain("attachment");
      expect(allowedDownloadRes.headers["cache-control"]).toBe("private, no-store");
      expect(allowedDownloadRes.rawPayload.equals(pdfBytes)).toBe(true);

      // Revoke allowDownload -> immediately returns 403 again.
      const disableDownloadRes = await app.inject({
        method: "PATCH",
        url: `/api/admin/media/project-presentations/${pres.id}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { allowDownload: false },
      });
      expect(disableDownloadRes.statusCode).toBe(200);

      const reblockedDownloadRes = await app.inject({
        method: "GET",
        url: `/api/media/project-presentations/${pres.id}/download`,
      });
      expect(reblockedDownloadRes.statusCode).toBe(403);

      // Unpublishing parent Project back to Draft immediately hides asset & presentation (even if allowDownload=true).
      await app.inject({
        method: "PATCH",
        url: `/api/admin/media/project-presentations/${pres.id}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { allowDownload: true },
      });
      await client.db
        .update(projects)
        .set({ publicationStatus: "draft" })
        .where(eq(projects.id, draftProject!.id));

      expect(
        (await app.inject({ method: "GET", url: `/api/media/project-assets/${assetId}` })).statusCode
      ).toBe(404);
      expect(
        (await app.inject({ method: "GET", url: `/api/media/project-presentations/${pres.id}` }))
          .statusCode
      ).toBe(404);
      expect(
        (
          await app.inject({
            method: "GET",
            url: `/api/media/project-presentations/${pres.id}/download`,
          })
        ).statusCode
      ).toBe(404);

      // Re-publish for subsequent cleanup checks.
      await client.db
        .update(projects)
        .set({ publicationStatus: "published" })
        .where(eq(projects.id, draftProject!.id));

      // 6. Supporting Document PDF on Education Entry: Draft -> 404 publicly, Published -> 200 inline.
      const docMultipart = buildMultipartPayload({
        fields: { educationEntryId: draftEdu!.id, title: "Degree Certificate" },
        files: [{ filename: "diploma.pdf", contentType: "application/pdf", content: pdfBytes }],
      });
      const uploadDocRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/supporting-documents",
        headers: { ...docMultipart.headers, authorization: `Bearer ${ownerToken}` },
        payload: docMultipart.payload,
      });
      expect(uploadDocRes.statusCode).toBe(201);
      const docId = uploadDocRes.json<{ document: { id: string } }>().document.id;

      expect(
        (await app.inject({ method: "GET", url: `/api/media/supporting-documents/${docId}` }))
          .statusCode
      ).toBe(404);
      expect(
        (
          await app.inject({
            method: "GET",
            url: `/api/admin/media/supporting-documents/${docId}`,
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).statusCode
      ).toBe(200);

      await client.db
        .update(educationEntries)
        .set({ publicationStatus: "published" })
        .where(eq(educationEntries.id, draftEdu!.id));

      const publicDocRes = await app.inject({
        method: "GET",
        url: `/api/media/supporting-documents/${docId}`,
      });
      expect(publicDocRes.statusCode).toBe(200);
      expect(publicDocRes.headers["content-disposition"]).toContain("inline");

      // 7. Primary CV singleton: empty -> 404, PUT -> 200 inline + noindex, replace cleans old file, DELETE -> 404.
      expect((await app.inject({ method: "GET", url: "/api/media/primary-cv" })).statusCode).toBe(
        404
      );

      const cv1Bytes = createTestPdf({ bodyText: "CV Version 1" });
      const cv1Multipart = buildMultipartPayload({
        fields: { title: "Primary CV v1" },
        files: [{ filename: "cv-v1.pdf", contentType: "application/pdf", content: cv1Bytes }],
      });
      const putCv1Res = await app.inject({
        method: "PUT",
        url: "/api/admin/media/primary-cv",
        headers: { ...cv1Multipart.headers, authorization: `Bearer ${ownerToken}` },
        payload: cv1Multipart.payload,
      });
      expect(putCv1Res.statusCode).toBe(200);
      const [dbCv1] = await client.db.select().from(primaryCv).where(eq(primaryCv.id, 1));
      const cv1DiskPath = path.join(runStorageDir, dbCv1!.storageKey);
      expect(fsSync.existsSync(cv1DiskPath)).toBe(true);

      const publicCv1Res = await app.inject({ method: "GET", url: "/api/media/primary-cv" });
      expect(publicCv1Res.statusCode).toBe(200);
      expect(publicCv1Res.headers["x-robots-tag"]).toBe("noindex, nofollow");
      expect(publicCv1Res.headers["content-disposition"]).toContain("inline");
      expect(publicCv1Res.rawPayload.equals(cv1Bytes)).toBe(true);

      // Replace Primary CV -> old disk file deleted automatically, new file active.
      const cv2Bytes = createTestPdf({ bodyText: "CV Version 2" });
      const cv2Multipart = buildMultipartPayload({
        fields: { title: "Primary CV v2" },
        files: [{ filename: "cv-v2.pdf", contentType: "application/pdf", content: cv2Bytes }],
      });
      const putCv2Res = await app.inject({
        method: "PUT",
        url: "/api/admin/media/primary-cv",
        headers: { ...cv2Multipart.headers, authorization: `Bearer ${ownerToken}` },
        payload: cv2Multipart.payload,
      });
      expect(putCv2Res.statusCode).toBe(200);
      const [dbCv2] = await client.db.select().from(primaryCv).where(eq(primaryCv.id, 1));
      expect(dbCv2!.storageKey).not.toBe(dbCv1!.storageKey);
      expect(fsSync.existsSync(cv1DiskPath)).toBe(false);
      expect(fsSync.existsSync(path.join(runStorageDir, dbCv2!.storageKey))).toBe(true);

      // Delete Primary CV -> removes DB row and disk file, restores 404.
      const delCvRes = await app.inject({
        method: "DELETE",
        url: "/api/admin/media/primary-cv",
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(delCvRes.statusCode).toBe(200);
      expect(fsSync.existsSync(path.join(runStorageDir, dbCv2!.storageKey))).toBe(false);
      expect((await app.inject({ method: "GET", url: "/api/media/primary-cv" })).statusCode).toBe(
        404
      );

      // 8. Delete asset / presentation / supporting document removes both DB row and disk file.
      const delAssetRes = await app.inject({
        method: "DELETE",
        url: `/api/admin/media/project-assets/${assetId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(delAssetRes.statusCode).toBe(200);
      expect(fsSync.existsSync(path.join(runStorageDir, dbAsset!.storageKey))).toBe(false);
      expect(
        (await app.inject({ method: "GET", url: `/api/media/project-assets/${assetId}` }))
          .statusCode
      ).toBe(404);

      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/media/project-presentations/${pres.id}`,
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).statusCode
      ).toBe(200);

      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/media/supporting-documents/${docId}`,
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).statusCode
      ).toBe(200);

      // Confirm zero temp files remain and private storage path never appeared in logs.
      expect(await fs.readdir(path.join(runStorageDir, "tmp"))).toEqual([]);
      const allLogs = logLines.join("");
      expect(allLogs).not.toContain(runStorageDir);
    } finally {
      await app.close();
    }
  });

  it("rejects malicious/oversized/quota-exceeding uploads and preserves DB/FS consistency on failures", async () => {
    await cleanTables();
    const runStorageDir = path.join(storageRoot, "failure-consistency");
    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      MEDIA_STORAGE_DIR: runStorageDir,
      MEDIA_MAX_IMAGE_BYTES: "2048",
      MEDIA_MAX_VIDEO_BYTES: "4096",
      MEDIA_MAX_PDF_BYTES: "8192",
      MEDIA_MAX_TOTAL_BYTES: "12000",
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const ownerToken = await createUserAndToken("OWNER", "owner-fail@example.test");
    const [proj] = await client.db
      .insert(projects)
      .values({
        slug: "consistency-project",
        title: "Consistency Project",
        summary: "Tests failure rollback",
        description: "Body",
        publicationStatus: "published",
      })
      .returning();

    const customStorage = new PrivateMediaStorage({
      storageDir: runStorageDir,
      maxConcurrentUploads: 1,
    });
    const app = await buildApp({
      env,
      enableWeb: false,
      dbClient: client,
      mediaStorage: customStorage,
    });
    try {
      // 0. Concurrent upload limit (429) enforced at HTTP layer when slot is occupied.
      const holdSlot = customStorage.acquireUploadSlot();
      try {
        const busyReq = buildMultipartPayload({
          fields: { projectId: proj!.id, kind: "image" },
          files: [{ filename: "busy.png", contentType: "image/png", content: createTestPng() }],
        });
        const busyRes = await app.inject({
          method: "POST",
          url: "/api/admin/media/project-assets",
          headers: { ...busyReq.headers, authorization: `Bearer ${ownerToken}` },
          payload: busyReq.payload,
        });
        expect(busyRes.statusCode).toBe(429);
      } finally {
        holdSlot();
      }

      // 1. Oversized image (> MEDIA_MAX_IMAGE_BYTES = 2048, < hardMax = 4096) rejected 413 with 0 temp/disk files.
      const bigJpeg = Buffer.concat([
        createTestJpeg({ width: 10, height: 10, commentPayload: "A".repeat(2500) }),
      ]);
      const bigImgReq = buildMultipartPayload({
        fields: { projectId: proj!.id, kind: "image" },
        files: [{ filename: "big.jpg", contentType: "image/jpeg", content: bigJpeg }],
      });
      const bigImgRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...bigImgReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: bigImgReq.payload,
      });
      expect(bigImgRes.statusCode).toBe(413);
      expect(await countFilesRecursive(runStorageDir)).toBe(0);

      // 2. Oversized beyond hardMaxBytes (> 8192) hits @fastify/multipart limit -> 413 with 0 temp/disk files.
      const hugeBuf = Buffer.concat([createTestMp4(9000)]);
      const hugeReq = buildMultipartPayload({
        fields: { projectId: proj!.id, kind: "video" },
        files: [{ filename: "huge.mp4", contentType: "video/mp4", content: hugeBuf }],
      });
      const hugeRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...hugeReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: hugeReq.payload,
      });
      expect(hugeRes.statusCode).toBe(413);
      expect(await countFilesRecursive(runStorageDir)).toBe(0);

      // 3. Empty file upload -> 400 with 0 temp/disk files.
      const emptyReq = buildMultipartPayload({
        fields: { projectId: proj!.id, title: "Empty Deck" },
        files: [{ filename: "empty.pdf", contentType: "application/pdf", content: Buffer.alloc(0) }],
      });
      const emptyRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-presentations",
        headers: { ...emptyReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: emptyReq.payload,
      });
      expect(emptyRes.statusCode).toBe(400);
      expect(await countFilesRecursive(runStorageDir)).toBe(0);

      // 4. SVG upload disguised as image/png -> 415 with 0 files persisted.
      const svgReq = buildMultipartPayload({
        fields: { projectId: proj!.id, kind: "image" },
        files: [
          {
            filename: "logo.png",
            contentType: "image/png",
            content: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
          },
        ],
      });
      const svgRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...svgReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: svgReq.payload,
      });
      expect(svgRes.statusCode).toBe(415);
      expect(await countFilesRecursive(runStorageDir)).toBe(0);

      // 4b. Non-PDF (PNG) uploaded to Primary CV & Presentation endpoints rejected 415 with 0 files persisted.
      const pngAsCvReq = buildMultipartPayload({
        fields: { title: "Bad CV" },
        files: [{ filename: "cv.pdf", contentType: "application/pdf", content: createTestPng() }],
      });
      const pngAsCvRes = await app.inject({
        method: "PUT",
        url: "/api/admin/media/primary-cv",
        headers: { ...pngAsCvReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: pngAsCvReq.payload,
      });
      expect(pngAsCvRes.statusCode).toBe(415);
      expect(await countFilesRecursive(runStorageDir)).toBe(0);

      // 4c. Malicious PDF with /JavaScript uploaded to presentations rejected 400 with 0 files persisted.
      const jsPdfReq = buildMultipartPayload({
        fields: { projectId: proj!.id, title: "Evil Deck" },
        files: [
          {
            filename: "evil.pdf",
            contentType: "application/pdf",
            content: createTestPdf({ extraDict: "/OpenAction << /S /JavaScript /JS (1) >> " }),
          },
        ],
      });
      const jsPdfRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-presentations",
        headers: { ...jsPdfReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: jsPdfReq.payload,
      });
      expect(jsPdfRes.statusCode).toBe(400);
      expect(await countFilesRecursive(runStorageDir)).toBe(0);

      // 5. Upload referencing nonexistent projectId -> 404 with 0 orphan files on disk.
      const missingParentReq = buildMultipartPayload({
        fields: { projectId: "00000000-0000-4000-8000-000000000001", kind: "image" },
        files: [{ filename: "ok.png", contentType: "image/png", content: createTestPng() }],
      });
      const missingParentRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...missingParentReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: missingParentReq.payload,
      });
      expect(missingParentRes.statusCode).toBe(404);
      expect(await countFilesRecursive(runStorageDir)).toBe(0);

      // 6. Aggregate storage quota enforcement (MEDIA_MAX_TOTAL_BYTES = 12000):
      // First ~7000-byte PDF succeeds; second ~7000-byte PDF exceeds 12000 -> 413 with zero leak.
      const pdf7000 = createTestPdf({ bodyText: "X".repeat(6800) });
      expect(pdf7000.length).toBeGreaterThan(6800);
      expect(pdf7000.length).toBeLessThan(8192);

      const firstQuotaReq = buildMultipartPayload({
        fields: { projectId: proj!.id, title: "Deck 1" },
        files: [{ filename: "deck1.pdf", contentType: "application/pdf", content: pdf7000 }],
      });
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/admin/media/project-presentations",
            headers: { ...firstQuotaReq.headers, authorization: `Bearer ${ownerToken}` },
            payload: firstQuotaReq.payload,
          })
        ).statusCode
      ).toBe(201);

      const secondQuotaReq = buildMultipartPayload({
        fields: { projectId: proj!.id, title: "Deck 2" },
        files: [{ filename: "deck2.pdf", contentType: "application/pdf", content: pdf7000 }],
      });
      const secondQuotaRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-presentations",
        headers: { ...secondQuotaReq.headers, authorization: `Bearer ${ownerToken}` },
        payload: secondQuotaReq.payload,
      });
      expect(secondQuotaRes.statusCode).toBe(413);
      expect(await countFilesRecursive(runStorageDir)).toBe(1);
      expect(await fs.readdir(path.join(runStorageDir, "tmp"))).toEqual([]);
    } finally {
      await app.close();
    }

    // 7. Service-level DB/FS failure rollback tests:
    // (a) Simulated disk commit failure rolls back DB insert cleanly.
    const rollbackDir = path.join(storageRoot, "rollback-test");
    const storage = new PrivateMediaStorage({ storageDir: rollbackDir, maxConcurrentUploads: 2 });
    await storage.ensureDirectories();
    const stagedPath = path.join(rollbackDir, "tmp", "staged-fail.png");
    await fs.writeFile(stagedPath, createTestPng());

    const commitSpy = vi
      .spyOn(storage, "commitTempFile")
      .mockRejectedValueOnce(new Error("ENOSPC: simulated disk full"));

    await expect(
      uploadProjectAsset(
        client.db,
        storage,
        {
          storageDir: rollbackDir,
          maxImageBytes: 10_000,
          maxVideoBytes: 10_000,
          maxPdfBytes: 10_000,
          maxTotalBytes: 100_000,
          maxConcurrentUploads: 2,
        },
        {
          projectId: proj!.id,
          kind: "image",
          file: {
            tempFilePath: stagedPath,
            rawOriginalFilename: "rollback.png",
            declaredClientMime: "image/png",
          },
        }
      )
    ).rejects.toThrow(/ENOSPC/);
    commitSpy.mockRestore();

    const rowsAfterFailedCommit = await client.db
      .select()
      .from(projectAssets)
      .where(eq(projectAssets.projectId, proj!.id));
    expect(rowsAfterFailedCommit).toHaveLength(0);

    // (b) Now commit a real asset, then simulate deleteStoredFile failure -> DB row is rolled back & preserved!
    const createdAsset = await uploadProjectAsset(
      client.db,
      storage,
      {
        storageDir: rollbackDir,
        maxImageBytes: 10_000,
        maxVideoBytes: 10_000,
        maxPdfBytes: 10_000,
        maxTotalBytes: 100_000,
        maxConcurrentUploads: 2,
      },
      {
        projectId: proj!.id,
        kind: "image",
        file: {
          tempFilePath: stagedPath,
          rawOriginalFilename: "keep-on-fail.png",
          declaredClientMime: "image/png",
        },
      }
    );

    const unlinkSpy = vi
      .spyOn(storage, "deleteStoredFile")
      .mockRejectedValueOnce(new Error("EACCES: simulated permission denied"));

    await expect(deleteProjectAsset(client.db, storage, createdAsset.id)).rejects.toThrow(/EACCES/);
    unlinkSpy.mockRestore();

    const stillExistsInDb = await client.db
      .select()
      .from(projectAssets)
      .where(eq(projectAssets.id, createdAsset.id));
    expect(stillExistsInDb).toHaveLength(1);
    expect(fsSync.existsSync(path.join(rollbackDir, createdAsset.storageKey))).toBe(true);
  });
});

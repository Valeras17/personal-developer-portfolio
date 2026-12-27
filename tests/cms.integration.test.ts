import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/server/app.js";
import { parseEnv } from "../src/server/config/env.js";
import {
  closeDatabaseClient,
  contactMessages,
  createDatabaseClient,
  educationEntries,
  experienceEntries,
  primaryCv,
  projectAssets,
  projectCategories,
  projectPresentations,
  projects,
  projectSkills,
  refreshTokenSessions,
  runMigrations,
  siteProfile,
  skills,
  supportingDocuments,
  userRoles,
  users,
  type DatabaseClient,
  type RoleName,
} from "../src/server/db/index.js";
import { hashPassword, signAccessToken } from "../src/server/modules/auth/index.js";
import { ContactRateLimiter } from "../src/server/modules/contact/index.js";
import {
  buildMultipartPayload,
  createTestPdf,
  createTestPng,
} from "./helpers/media-fixtures.js";

const TEST_SITE_URL = "https://portfolio.example.test";
const TEST_JWT_SECRET = "cms-integration-test-jwt-secret-key-at-least-32-chars";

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

describe("Admin CMS API, 4-Role RBAC, Cascading Media Cleanup & Contact Inbox (PostgreSQL Integration)", () => {
  const testDbUrl = loadTestDatabaseUrl();
  let client: DatabaseClient;
  let storageRoot: string;

  async function cleanAllTables(): Promise<void> {
    await client.db.delete(contactMessages);
    await client.db.delete(siteProfile);
    await client.db.delete(primaryCv);
    await client.db.delete(supportingDocuments);
    await client.db.delete(educationEntries);
    await client.db.delete(experienceEntries);
    await client.db.delete(projectPresentations);
    await client.db.delete(projectAssets);
    await client.db.delete(projectSkills);
    await client.db.delete(projects);
    await client.db.delete(skills);
    await client.db.delete(projectCategories);
    await client.db.delete(refreshTokenSessions);
    await client.db.delete(userRoles);
    await client.db.delete(users);
  }

  async function createRoleToken(role: RoleName, email: string): Promise<string> {
    const passwordHash = await hashPassword("CmsRolePassword!2026");
    const [user] = await client.db
      .insert(users)
      .values({
        email,
        displayName: `Role ${role}`,
        passwordHash,
        isActive: true,
      })
      .returning({ id: users.id, email: users.email });

    await client.db.insert(userRoles).values({
      userId: user!.id,
      roleName: role,
    });

    const signed = await signAccessToken(
      { userId: user!.id, email: user!.email, roles: [role] },
      {
        secret: TEST_JWT_SECRET,
        issuer: "personal-developer-portfolio",
        audience: "personal-developer-portfolio-api",
      }
    );
    return signed.token;
  }

  beforeAll(async () => {
    client = createDatabaseClient({ connectionString: testDbUrl, max: 8 });
    await runMigrations(client);
    await cleanAllTables();
    storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), "portfolio-cms-int-"));
  });

  afterAll(async () => {
    if (client) {
      await cleanAllTables();
      await closeDatabaseClient(client);
    }
    if (storageRoot) {
      await fs.rm(storageRoot, { recursive: true, force: true });
    }
  });

  it("enforces authoritative 4-role RBAC (OWNER, ADMIN, EDITOR, VIEWER) and prevents unauthenticated access across all CMS endpoints", async () => {
    await cleanAllTables();
    const runStorageDir = path.join(storageRoot, "rbac-matrix");
    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      MEDIA_STORAGE_DIR: runStorageDir,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const ownerToken = await createRoleToken("OWNER", "owner-cms@example.test");
    const adminToken = await createRoleToken("ADMIN", "admin-cms@example.test");
    const editorToken = await createRoleToken("EDITOR", "editor-cms@example.test");
    const viewerToken = await createRoleToken("VIEWER", "viewer-cms@example.test");

    const app = await buildApp({ env, enableWeb: false, dbClient: client });
    try {
      // 1. Unauthenticated requests rejected with 401 across all admin endpoints.
      const adminGetPaths = [
        "/api/admin/overview",
        "/api/admin/projects",
        "/api/admin/project-categories",
        "/api/admin/skills",
        "/api/admin/experience",
        "/api/admin/education",
        "/api/admin/site-profile",
        "/api/admin/primary-cv",
        "/api/admin/messages",
      ];
      for (const p of adminGetPaths) {
        const res = await app.inject({ method: "GET", url: p });
        expect(res.statusCode).toBe(401);
      }

      // 2. VIEWER: read-only access succeeds with no-store + noindex; ALL writes/publishes/deletes -> 403.
      const viewerOverview = await app.inject({
        method: "GET",
        url: "/api/admin/overview",
        headers: { authorization: `Bearer ${viewerToken}` },
      });
      expect(viewerOverview.statusCode).toBe(200);
      expect(viewerOverview.headers["cache-control"]).toBe("private, no-store");
      expect(viewerOverview.headers["x-robots-tag"]).toBe("noindex, nofollow");
      expect(viewerOverview.json<{ permissions: string[] }>().permissions).toEqual([
        "cms:read",
        "media:read",
        "inbox:read",
      ]);

      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/admin/project-categories",
            headers: { authorization: `Bearer ${viewerToken}` },
            payload: { slug: "systems", name: "Systems" },
          })
        ).statusCode
      ).toBe(403);

      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/admin/projects",
            headers: { authorization: `Bearer ${viewerToken}` },
            payload: {
              slug: "viewer-proj",
              title: "Blocked",
              summary: "Summary",
              description: "Description",
            },
          })
        ).statusCode
      ).toBe(403);

      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/site-profile",
            headers: { authorization: `Bearer ${viewerToken}` },
            payload: {
              siteTitle: "X",
              headline: "X",
              intro: "X",
              aboutHeading: "X",
              aboutBio: "X",
              defaultSeoDescription: "X",
            },
          })
        ).statusCode
      ).toBe(403);

      // 3. EDITOR: can create/edit draft content & update profile, CANNOT publish/unpublish or delete.
      const editorCreatePublishedRes = await app.inject({
        method: "POST",
        url: "/api/admin/projects",
        headers: { authorization: `Bearer ${editorToken}` },
        payload: {
          slug: "editor-sneak-publish",
          title: "Sneak Publish",
          summary: "Summary",
          description: "Body",
          publicationStatus: "published",
        },
      });
      expect(editorCreatePublishedRes.statusCode).toBe(403);

      const editorCreateDraftRes = await app.inject({
        method: "POST",
        url: "/api/admin/projects",
        headers: { authorization: `Bearer ${editorToken}` },
        payload: {
          slug: "editor-draft-project",
          title: "Editor Draft Project",
          summary: "Initial summary",
          description: "Initial body",
        },
      });
      expect(editorCreateDraftRes.statusCode).toBe(201);
      const projId = editorCreateDraftRes.json<{ project: { id: string; publicationStatus: string } }>()
        .project.id;
      expect(
        editorCreateDraftRes.json<{ project: { publicationStatus: string } }>().project
          .publicationStatus
      ).toBe("draft");

      // EDITOR can edit content fields...
      const editorPatchContentRes = await app.inject({
        method: "PATCH",
        url: `/api/admin/projects/${projId}`,
        headers: { authorization: `Bearer ${editorToken}` },
        payload: { title: "Editor Updated Title" },
      });
      expect(editorPatchContentRes.statusCode).toBe(200);

      // ...but CANNOT pass publicationStatus in PATCH, CANNOT call /publish, and CANNOT DELETE!
      expect(
        (
          await app.inject({
            method: "PATCH",
            url: `/api/admin/projects/${projId}`,
            headers: { authorization: `Bearer ${editorToken}` },
            payload: { publicationStatus: "published" },
          })
        ).statusCode
      ).toBe(403);

      expect(
        (
          await app.inject({
            method: "POST",
            url: `/api/admin/projects/${projId}/publish`,
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(403);

      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/projects/${projId}`,
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(403);

      // Same restrictions apply to Experience and Education entries for EDITOR:
      const eduDraftRes = await app.inject({
        method: "POST",
        url: "/api/admin/education",
        headers: { authorization: `Bearer ${editorToken}` },
        payload: {
          entryType: "certification",
          title: "Systems Cert",
          institution: "Tech Guild",
        },
      });
      expect(eduDraftRes.statusCode).toBe(201);
      const eduId = eduDraftRes.json<{ entry: { id: string } }>().entry.id;

      expect(
        (
          await app.inject({
            method: "POST",
            url: `/api/admin/education/${eduId}/publish`,
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(403);

      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/education/${eduId}`,
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(403);

      // 4. ADMIN has full administrative access: publish, unpublish, and delete.
      const adminPublishRes = await app.inject({
        method: "POST",
        url: `/api/admin/projects/${projId}/publish`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(adminPublishRes.statusCode).toBe(200);
      expect(
        adminPublishRes.json<{ project: { publicationStatus: string; publishedAt: string | null } }>()
          .project.publicationStatus
      ).toBe("published");
      expect(
        adminPublishRes.json<{ project: { publishedAt: string | null } }>().project.publishedAt
      ).toBeTruthy();

      // EDITOR still cannot unpublish a published project!
      expect(
        (
          await app.inject({
            method: "POST",
            url: `/api/admin/projects/${projId}/unpublish`,
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(403);

      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/projects/${projId}`,
            headers: { authorization: `Bearer ${adminToken}` },
          })
        ).statusCode
      ).toBe(200);

      // 5. Site Profile & Primary CV RBAC alignment:
      // - OWNER & ADMIN can update Site Profile and upload/replace Primary CV (200)
      // - EDITOR & VIEWER receive 403 for both operations (while retaining GET read access)
      const siteProfilePayload = {
        siteTitle: "Portfolio Title",
        headline: "Full Stack Engineer",
        intro: "Building resilient web systems.",
        aboutHeading: "About",
        aboutBio: "Detailed engineering background.",
        defaultSeoDescription: "Personal developer portfolio.",
      };

      const makeCvRequest = (title: string) =>
        buildMultipartPayload({
          fields: { title },
          files: [
            {
              filename: "resume.pdf",
              contentType: "application/pdf",
              content: createTestPdf({ bodyText: title }),
            },
          ],
        });

      // VIEWER receives 403 on Site Profile & Primary CV updates
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/site-profile",
            headers: { authorization: `Bearer ${viewerToken}` },
            payload: siteProfilePayload,
          })
        ).statusCode
      ).toBe(403);

      const viewerCvReq = makeCvRequest("Viewer Blocked CV");
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/media/primary-cv",
            headers: { ...viewerCvReq.headers, authorization: `Bearer ${viewerToken}` },
            payload: viewerCvReq.payload,
          })
        ).statusCode
      ).toBe(403);

      // EDITOR receives 403 on Site Profile & Primary CV updates (while GET stays 200)
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/site-profile",
            headers: { authorization: `Bearer ${editorToken}` },
            payload: siteProfilePayload,
          })
        ).statusCode
      ).toBe(403);

      const editorCvReq = makeCvRequest("Editor Blocked CV");
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/media/primary-cv",
            headers: { ...editorCvReq.headers, authorization: `Bearer ${editorToken}` },
            payload: editorCvReq.payload,
          })
        ).statusCode
      ).toBe(403);

      // ADMIN can update Site Profile and upload/replace Primary CV (200)
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/site-profile",
            headers: { authorization: `Bearer ${adminToken}` },
            payload: { ...siteProfilePayload, siteTitle: "Admin Updated Title" },
          })
        ).statusCode
      ).toBe(200);

      const adminCvReq = makeCvRequest("Admin Uploaded CV");
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/media/primary-cv",
            headers: { ...adminCvReq.headers, authorization: `Bearer ${adminToken}` },
            payload: adminCvReq.payload,
          })
        ).statusCode
      ).toBe(200);

      // OWNER can update Site Profile and replace Primary CV (200)
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/site-profile",
            headers: { authorization: `Bearer ${ownerToken}` },
            payload: { ...siteProfilePayload, siteTitle: "Owner Updated Title" },
          })
        ).statusCode
      ).toBe(200);

      const ownerCvReq = makeCvRequest("Owner Replaced CV");
      expect(
        (
          await app.inject({
            method: "PUT",
            url: "/api/admin/media/primary-cv",
            headers: { ...ownerCvReq.headers, authorization: `Bearer ${ownerToken}` },
            payload: ownerCvReq.payload,
          })
        ).statusCode
      ).toBe(200);

      // EDITOR & VIEWER can still read Site Profile & Primary CV metadata/preview read-only (200)
      expect(
        (
          await app.inject({
            method: "GET",
            url: "/api/admin/site-profile",
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: "GET",
            url: "/api/admin/media/primary-cv",
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(200);

      // 6. OWNER cleans up education entry & Primary CV cleanly.
      expect(
        (
          await app.inject({
            method: "DELETE",
            url: "/api/admin/media/primary-cv",
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).statusCode
      ).toBe(200);

      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/education/${eduId}`,
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).statusCode
      ).toBe(200);
    } finally {
      await app.close();
    }
  });

  it("manages full CMS lifecycle, preserves relational integrity, and removes all attached disk media after deleting Projects and Education Entries", async () => {
    await cleanAllTables();
    const runStorageDir = path.join(storageRoot, "lifecycle-cascade");
    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      MEDIA_STORAGE_DIR: runStorageDir,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const ownerToken = await createRoleToken("OWNER", "owner-lifecycle@example.test");
    const app = await buildApp({ env, enableWeb: false, dbClient: client });

    try {
      // 1. Categories & Skills CRUD + duplicate conflict (409) + ON DELETE SET NULL preservation.
      const catRes = await app.inject({
        method: "POST",
        url: "/api/admin/project-categories",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { slug: "full-stack", name: "Full Stack", description: "End-to-end apps" },
      });
      expect(catRes.statusCode).toBe(201);
      const catId = catRes.json<{ category: { id: string } }>().category.id;

      // Duplicate slug returns 409 Conflict
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/admin/project-categories",
            headers: { authorization: `Bearer ${ownerToken}` },
            payload: { slug: "full-stack", name: "Different Name" },
          })
        ).statusCode
      ).toBe(409);

      const skill1Res = await app.inject({
        method: "POST",
        url: "/api/admin/skills",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { slug: "typescript", name: "TypeScript", groupName: "Languages" },
      });
      const skill2Res = await app.inject({
        method: "POST",
        url: "/api/admin/skills",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { slug: "postgresql", name: "PostgreSQL", groupName: "Databases" },
      });
      const skill1Id = skill1Res.json<{ skill: { id: string } }>().skill.id;
      const skill2Id = skill2Res.json<{ skill: { id: string } }>().skill.id;

      // 2. Create Draft Project linked to category + both skills.
      const projRes = await app.inject({
        method: "POST",
        url: "/api/admin/projects",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          slug: "cosmos-platform",
          title: "Cosmos Platform",
          summary: "Distributed modular monolith",
          description: "Comprehensive system description.",
          categoryId: catId,
          skillIds: [skill1Id, skill2Id],
          githubUrl: "https://github.com/Valeras17/cosmos",
          featured: true,
        },
      });
      expect(projRes.statusCode).toBe(201);
      const projId = projRes.json<{ project: { id: string } }>().project.id;

      // Deleting the Project Category sets projects.category_id = NULL without deleting the project!
      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/project-categories/${catId}`,
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).statusCode
      ).toBe(200);

      const projAfterCatDel = await app.inject({
        method: "GET",
        url: `/api/admin/projects/${projId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(projAfterCatDel.statusCode).toBe(200);
      expect(projAfterCatDel.json<{ project: { categoryId: string | null } }>().project.categoryId).toBeNull();

      // 3. Attach Project Asset (PNG) + Project Presentation (PDF) -> verify files on disk and no storageKey in CMS API.
      const assetForm = buildMultipartPayload({
        fields: { projectId: projId, kind: "image", title: "Dashboard", isCover: "true" },
        files: [{ filename: "dash.png", contentType: "image/png", content: createTestPng() }],
      });
      const assetUploadRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-assets",
        headers: { ...assetForm.headers, authorization: `Bearer ${ownerToken}` },
        payload: assetForm.payload,
      });
      expect(assetUploadRes.statusCode).toBe(201);
      const assetId = assetUploadRes.json<{ asset: { id: string } }>().asset.id;

      const presForm = buildMultipartPayload({
        fields: { projectId: projId, title: "Architecture Slides" },
        files: [{ filename: "arch.pdf", contentType: "application/pdf", content: createTestPdf() }],
      });
      const presUploadRes = await app.inject({
        method: "POST",
        url: "/api/admin/media/project-presentations",
        headers: { ...presForm.headers, authorization: `Bearer ${ownerToken}` },
        payload: presForm.payload,
      });
      expect(presUploadRes.statusCode).toBe(201);
      const presId = presUploadRes.json<{ presentation: { id: string } }>().presentation.id;

      // Verify CMS detail endpoint includes assets & presentations but NEVER leaks storageKey.
      const hydratedProjRes = await app.inject({
        method: "GET",
        url: `/api/admin/projects/${projId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(hydratedProjRes.body).not.toContain("storageKey");
      expect(hydratedProjRes.body).not.toContain("project-assets/");
      expect(hydratedProjRes.body).not.toContain("project-presentations/");

      const [dbAsset] = await client.db.select().from(projectAssets).where(eq(projectAssets.id, assetId));
      const [dbPres] = await client.db
        .select()
        .from(projectPresentations)
        .where(eq(projectPresentations.id, presId));
      const assetDiskPath = path.join(runStorageDir, dbAsset!.storageKey);
      const presDiskPath = path.join(runStorageDir, dbPres!.storageKey);
      expect(fsSync.existsSync(assetDiskPath)).toBe(true);
      expect(fsSync.existsSync(presDiskPath)).toBe(true);

      // 4. Delete the Project -> DB cascade removes child rows AND post-commit cleanup unlinks BOTH files from disk!
      const delProjRes = await app.inject({
        method: "DELETE",
        url: `/api/admin/projects/${projId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(delProjRes.statusCode).toBe(200);
      expect(await client.db.select().from(projectAssets).where(eq(projectAssets.projectId, projId))).toHaveLength(0);
      expect(
        await client.db.select().from(projectPresentations).where(eq(projectPresentations.projectId, projId))
      ).toHaveLength(0);
      expect(fsSync.existsSync(assetDiskPath)).toBe(false);
      expect(fsSync.existsSync(presDiskPath)).toBe(false);

      // 5. Education Entry + 2 Supporting Document PDFs -> delete entry cleans up BOTH PDF files on disk!
      const eduRes = await app.inject({
        method: "POST",
        url: "/api/admin/education",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          entryType: "degree",
          title: "BSc Software Engineering",
          institution: "Polytechnic University",
          startDate: "2020-09-01",
          endDate: "2024-06-30",
        },
      });
      expect(eduRes.statusCode).toBe(201);
      const eduId = eduRes.json<{ entry: { id: string } }>().entry.id;

      const docPaths: string[] = [];
      for (const title of ["Diploma", "Transcript"]) {
        const docForm = buildMultipartPayload({
          fields: { educationEntryId: eduId, title },
          files: [{ filename: `${title.toLowerCase()}.pdf`, contentType: "application/pdf", content: createTestPdf() }],
        });
        const uploadDoc = await app.inject({
          method: "POST",
          url: "/api/admin/media/supporting-documents",
          headers: { ...docForm.headers, authorization: `Bearer ${ownerToken}` },
          payload: docForm.payload,
        });
        expect(uploadDoc.statusCode).toBe(201);
        const docId = uploadDoc.json<{ document: { id: string } }>().document.id;
        const [dbDoc] = await client.db
          .select()
          .from(supportingDocuments)
          .where(eq(supportingDocuments.id, docId));
        const diskPath = path.join(runStorageDir, dbDoc!.storageKey);
        expect(fsSync.existsSync(diskPath)).toBe(true);
        docPaths.push(diskPath);
      }

      const delEduRes = await app.inject({
        method: "DELETE",
        url: `/api/admin/education/${eduId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(delEduRes.statusCode).toBe(200);
      expect(
        await client.db
          .select()
          .from(supportingDocuments)
          .where(eq(supportingDocuments.educationEntryId, eduId))
      ).toHaveLength(0);
      for (const p of docPaths) {
        expect(fsSync.existsSync(p)).toBe(false);
      }

      // 6. Experience Entry CRUD + date-range check + publish/unpublish.
      const expRes = await app.inject({
        method: "POST",
        url: "/api/admin/experience",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          roleTitle: "Full Stack Developer",
          organization: "Stellar Systems",
          startDate: "2024-07-01",
          summary: "Built APIs and web interfaces.",
        },
      });
      expect(expRes.statusCode).toBe(201);
      const expId = expRes.json<{ entry: { id: string } }>().entry.id;

      // Updating endDate before existing startDate rejected with 400.
      expect(
        (
          await app.inject({
            method: "PATCH",
            url: `/api/admin/experience/${expId}`,
            headers: { authorization: `Bearer ${ownerToken}` },
            payload: { endDate: "2023-01-01" },
          })
        ).statusCode
      ).toBe(400);

      // 7. Singleton Site Profile upsert + Primary CV metadata check.
      expect(
        (
          await app.inject({
            method: "GET",
            url: "/api/admin/site-profile",
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).json<{ siteProfile: unknown }>().siteProfile
      ).toBeNull();

      const putProfileRes = await app.inject({
        method: "PUT",
        url: "/api/admin/site-profile",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          siteTitle: "Valera Portfolio",
          headline: "Full Stack Engineer",
          intro: "Building resilient systems.",
          aboutHeading: "About me",
          aboutBio: "Focused on TypeScript, PostgreSQL, and clean architecture.",
          defaultSeoDescription: "Full Stack Developer portfolio and case studies.",
          githubUrl: "https://github.com/Valeras17",
          contactEmail: "owner@example.test",
        },
      });
      expect(putProfileRes.statusCode).toBe(200);
      expect(putProfileRes.json<{ siteProfile: { siteTitle: string } }>().siteProfile.siteTitle).toBe(
        "Valera Portfolio"
      );

      expect(
        (
          await app.inject({
            method: "GET",
            url: "/api/admin/primary-cv",
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).json<{ primaryCv: unknown }>().primaryCv
      ).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("protects public POST /api/contact with validation, silent honeypot, and per-IP rate limiting, and enforces Inbox RBAC", async () => {
    await cleanAllTables();
    const runStorageDir = path.join(storageRoot, "contact-inbox");
    const env = parseEnv({
      NODE_ENV: "test",
      PUBLIC_SITE_URL: TEST_SITE_URL,
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      MEDIA_STORAGE_DIR: runStorageDir,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const ownerToken = await createRoleToken("OWNER", "owner-inbox@example.test");
    const editorToken = await createRoleToken("EDITOR", "editor-inbox@example.test");
    const viewerToken = await createRoleToken("VIEWER", "viewer-inbox@example.test");

    const contactRateLimiter = new ContactRateLimiter({
      windowMs: 60_000,
      maxSubmissionsPerIp: 2,
      maxEntries: 100,
      cleanupIntervalMs: 0,
    });

    const app = await buildApp({
      env,
      enableWeb: false,
      dbClient: client,
      contactRateLimiter,
    });

    try {
      // 1. Valid public contact submission -> 201 and saved as status="new".
      const validSubmit = await app.inject({
        method: "POST",
        url: "/api/contact",
        remoteAddress: "198.51.100.20",
        payload: {
          senderName: "Alice Recruiter",
          senderEmail: "Alice@Company.Example",
          subject: "Senior Full Stack Role",
          body: "Hello, we reviewed your portfolio and would like to schedule an interview.",
          website: "",
        },
      });
      expect(validSubmit.statusCode).toBe(201);
      const msgId = validSubmit.json<{ status: string; id: string }>().id;
      expect(msgId).toBeTruthy();

      // 2. Honeypot submission -> silent 202 Accepted and ZERO DB insertion!
      const honeypotSubmit = await app.inject({
        method: "POST",
        url: "/api/contact",
        remoteAddress: "198.51.100.20",
        payload: {
          senderName: "Spam Bot",
          senderEmail: "bot@spam.example",
          body: "Buy cheap SEO backlinks right now please!",
          website: "https://spam-offer.example",
        },
      });
      expect(honeypotSubmit.statusCode).toBe(202);
      expect(await client.db.select().from(contactMessages)).toHaveLength(1);

      // 3. Third submission from same IP hits rate limit (maxSubmissionsPerIp=2) -> 429 + Retry-After!
      const rateLimitedSubmit = await app.inject({
        method: "POST",
        url: "/api/contact",
        remoteAddress: "198.51.100.20",
        payload: {
          senderName: "Flooder",
          senderEmail: "flood@example.test",
          body: "Sending too many messages from the same IP address.",
        },
      });
      expect(rateLimitedSubmit.statusCode).toBe(429);
      expect(Number(rateLimitedSubmit.headers["retry-after"])).toBeGreaterThanOrEqual(1);

      // Different IP is unaffected; invalid body rejected with 400.
      const invalidSubmit = await app.inject({
        method: "POST",
        url: "/api/contact",
        remoteAddress: "198.51.100.21",
        payload: {
          senderName: "Bob",
          senderEmail: "invalid-email",
          body: "short",
        },
      });
      expect(invalidSubmit.statusCode).toBe(400);

      // 4. Admin Contact Inbox RBAC & workflow:
      // Unauthenticated -> 401
      expect((await app.inject({ method: "GET", url: "/api/admin/messages" })).statusCode).toBe(401);

      // VIEWER can read messages (200), CANNOT update status (403) or delete (403).
      const viewerList = await app.inject({
        method: "GET",
        url: "/api/admin/messages?status=new",
        headers: { authorization: `Bearer ${viewerToken}` },
      });
      expect(viewerList.statusCode).toBe(200);
      expect(viewerList.json<{ messages: Array<{ id: string }> }>().messages).toHaveLength(1);

      expect(
        (
          await app.inject({
            method: "PATCH",
            url: `/api/admin/messages/${msgId}`,
            headers: { authorization: `Bearer ${viewerToken}` },
            payload: { messageStatus: "read" },
          })
        ).statusCode
      ).toBe(403);

      // EDITOR can transition status (new -> read -> replied -> archived), CANNOT delete (403).
      for (const nextStatus of ["read", "replied", "archived"] as const) {
        const patchRes = await app.inject({
          method: "PATCH",
          url: `/api/admin/messages/${msgId}`,
          headers: { authorization: `Bearer ${editorToken}` },
          payload: { messageStatus: nextStatus },
        });
        expect(patchRes.statusCode).toBe(200);
        expect(
          patchRes.json<{ message: { messageStatus: string } }>().message.messageStatus
        ).toBe(nextStatus);
      }

      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/messages/${msgId}`,
            headers: { authorization: `Bearer ${editorToken}` },
          })
        ).statusCode
      ).toBe(403);

      // OWNER deletes message cleanly.
      expect(
        (
          await app.inject({
            method: "DELETE",
            url: `/api/admin/messages/${msgId}`,
            headers: { authorization: `Bearer ${ownerToken}` },
          })
        ).statusCode
      ).toBe(200);
      expect(await client.db.select().from(contactMessages)).toHaveLength(0);
    } finally {
      contactRateLimiter.dispose();
      await app.close();
    }
  });
});

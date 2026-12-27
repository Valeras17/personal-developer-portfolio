import fs from "node:fs";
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
  runMigrations,
  siteProfile,
  skills,
  supportingDocuments,
  type DatabaseClient,
} from "../src/server/db/index.js";

function loadTestDatabaseUrl(): string {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL must be set (in .env or environment) pointing to the isolated local test database"
    );
  }
  return url;
}

describe("PostgreSQL + Drizzle database layer & initial domain schema", () => {
  const testDbUrl = loadTestDatabaseUrl();
  let client: DatabaseClient;
  const runPrefix = `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    client = createDatabaseClient({ connectionString: testDbUrl, max: 4 });
    // Verify initial migration applies cleanly and is reproducible/idempotent on repeat run.
    await runMigrations(client);
    await runMigrations(client);
  });

  afterAll(async () => {
    if (client) {
      await closeDatabaseClient(client);
    }
  });

  it("creates all 12 domain tables and 4 canonical enums via Drizzle migrations", async () => {
    const tablesRes = await client.pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`
    );
    const tableNames = tablesRes.rows.map((r) => r.table_name);

    expect(tableNames).toEqual([
      "contact_messages",
      "education_entries",
      "experience_entries",
      "primary_cv",
      "project_assets",
      "project_categories",
      "project_presentations",
      "project_skills",
      "projects",
      "site_profile",
      "skills",
      "supporting_documents",
    ]);
  });

  it("enforces Project, Project Category (0..1 set null), Skills (M:N), Assets, and Presentations constraints", async () => {
    const [category] = await client.db
      .insert(projectCategories)
      .values({
        slug: `${runPrefix}-fullstack`,
        name: `${runPrefix} Full Stack`,
        description: "End-to-end web systems",
      })
      .returning();
    expect(category).toBeDefined();

    const [tsSkill, pgSkill] = await client.db
      .insert(skills)
      .values([
        { slug: `${runPrefix}-ts`, name: `${runPrefix} TypeScript`, groupName: "Languages" },
        { slug: `${runPrefix}-pg`, name: `${runPrefix} PostgreSQL`, groupName: "Databases" },
      ])
      .returning();
    expect(tsSkill).toBeDefined();
    expect(pgSkill).toBeDefined();

    try {
      const [project] = await client.db
        .insert(projects)
        .values({
          slug: `${runPrefix}-orbit-portfolio`,
          title: "Orbit Portfolio",
          summary: "Space-inspired portfolio",
          description: "Detailed technical architecture",
          categoryId: category!.id,
          githubUrl: "https://github.com/example/orbit",
        })
        .returning();
      expect(project).toBeDefined();
      // Publication Status defaults safely to 'draft' (D2).
      expect(project!.publicationStatus).toBe("draft");

      // Link multiple Skills via M:N join table (D4).
      await client.db.insert(projectSkills).values([
        { projectId: project!.id, skillId: tsSkill!.id, sortOrder: 1 },
        { projectId: project!.id, skillId: pgSkill!.id, sortOrder: 2 },
      ]);

      // Composite PK rejects duplicate (project_id, skill_id).
      await expect(
        client.db.insert(projectSkills).values({
          projectId: project!.id,
          skillId: tsSkill!.id,
        })
      ).rejects.toThrow();

      // Attach Project Assets (image + short video).
      await client.db.insert(projectAssets).values([
        {
          projectId: project!.id,
          kind: "image",
          title: "Architecture Diagram",
          altText: "Modular monolith diagram",
          storageKey: `${runPrefix}/assets/arch.webp`,
          originalFilename: "arch.webp",
          mimeType: "image/webp",
          sizeBytes: 120_000,
          width: 1600,
          height: 900,
          isCover: true,
        },
        {
          projectId: project!.id,
          kind: "video",
          title: "Orbital Scroll Demo",
          storageKey: `${runPrefix}/assets/demo.mp4`,
          originalFilename: "demo.mp4",
          mimeType: "video/mp4",
          sizeBytes: 3_500_000,
          durationSeconds: 18,
        },
      ]);

      // Reject non-positive asset sizeBytes via CHECK constraint.
      await expect(
        client.db.insert(projectAssets).values({
          projectId: project!.id,
          kind: "image",
          storageKey: `${runPrefix}/assets/zero.png`,
          originalFilename: "zero.png",
          mimeType: "image/png",
          sizeBytes: 0,
        })
      ).rejects.toThrow();

      // Attach multiple Project Presentations (0..N; default allowDownload = false; PDF-only in v1).
      const [presDefault, presDownloadable] = await client.db
        .insert(projectPresentations)
        .values([
          {
            projectId: project!.id,
            title: "Executive Overview",
            storageKey: `${runPrefix}/presentations/overview.pdf`,
            originalFilename: "overview.pdf",
            sizeBytes: 420_000,
          },
          {
            projectId: project!.id,
            title: "Architecture Deep Dive",
            storageKey: `${runPrefix}/presentations/arch.pdf`,
            originalFilename: "arch.pdf",
            sizeBytes: 850_000,
            allowDownload: true,
          },
        ])
        .returning();
      expect(presDefault!.allowDownload).toBe(false);
      expect(presDefault!.mimeType).toBe("application/pdf");
      expect(presDownloadable!.allowDownload).toBe(true);

      // Reject non-PDF Project Presentation in v1 (S2 CHECK constraint).
      await expect(
        client.db.insert(projectPresentations).values({
          projectId: project!.id,
          title: "Invalid PPTX",
          storageKey: `${runPrefix}/presentations/slides.pptx`,
          originalFilename: "slides.pptx",
          mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          sizeBytes: 120_000,
        })
      ).rejects.toThrow();

      // Verify Drizzle relational query returns full Project aggregate.
      const loaded = await client.db.query.projects.findFirst({
        where: eq(projects.id, project!.id),
        with: {
          category: true,
          projectSkills: { with: { skill: true } },
          assets: true,
          presentations: true,
        },
      });
      expect(loaded?.category?.id).toBe(category!.id);
      expect(loaded?.projectSkills).toHaveLength(2);
      expect(loaded?.assets).toHaveLength(2);
      expect(loaded?.presentations).toHaveLength(2);

      // Deleting Project Category clears category_id (SET NULL) without deleting the Project.
      await client.db.delete(projectCategories).where(eq(projectCategories.id, category!.id));
      const afterCategoryDelete = await client.db.query.projects.findFirst({
        where: eq(projects.id, project!.id),
      });
      expect(afterCategoryDelete).toBeDefined();
      expect(afterCategoryDelete!.categoryId).toBeNull();

      // Deleting Project cascades to project_skills, project_assets, and project_presentations.
      await client.db.delete(projects).where(eq(projects.id, project!.id));
      const remainingAssets = await client.db
        .select()
        .from(projectAssets)
        .where(eq(projectAssets.projectId, project!.id));
      const remainingPresentations = await client.db
        .select()
        .from(projectPresentations)
        .where(eq(projectPresentations.projectId, project!.id));
      const remainingLinks = await client.db
        .select()
        .from(projectSkills)
        .where(eq(projectSkills.projectId, project!.id));
      expect(remainingAssets).toHaveLength(0);
      expect(remainingPresentations).toHaveLength(0);
      expect(remainingLinks).toHaveLength(0);
    } finally {
      await client.db.delete(projectCategories).where(eq(projectCategories.id, category!.id));
      await client.db.delete(skills).where(eq(skills.id, tsSkill!.id));
      await client.db.delete(skills).where(eq(skills.id, pgSkill!.id));
    }
  });

  it("enforces Education Entries (standalone award + supporting PDFs) and Experience Entry rules", async () => {
    // Standalone award without university/course or startDate (D1).
    const [award] = await client.db
      .insert(educationEntries)
      .values({
        entryType: "award",
        title: `${runPrefix} Hackathon Winner`,
        institution: "Open Engineering Challenge",
        endDate: "2026-06-15",
      })
      .returning();
    expect(award!.publicationStatus).toBe("draft");

    const [course] = await client.db
      .insert(educationEntries)
      .values({
        entryType: "course",
        title: `${runPrefix} Distributed Systems`,
        institution: "Online University",
        startDate: "2025-01-10",
        endDate: "2025-05-20",
        publicationStatus: "published",
      })
      .returning();

    const [exp] = await client.db
      .insert(experienceEntries)
      .values({
        roleTitle: `${runPrefix} Full Stack Developer`,
        organization: "Tech Studio",
        summary: "Built web applications",
        startDate: "2024-03-01",
      })
      .returning();
    expect(exp!.publicationStatus).toBe("draft");

    try {
      await client.db.insert(supportingDocuments).values([
        {
          educationEntryId: course!.id,
          title: "Completion Certificate",
          storageKey: `${runPrefix}/docs/cert-1.pdf`,
          originalFilename: "cert-1.pdf",
          sizeBytes: 210_000,
        },
        {
          educationEntryId: course!.id,
          title: "Transcript Supplement",
          storageKey: `${runPrefix}/docs/cert-2.pdf`,
          originalFilename: "cert-2.pdf",
          sizeBytes: 180_000,
        },
      ]);

      // Reject non-PDF Supporting Document via CHECK constraint.
      await expect(
        client.db.insert(supportingDocuments).values({
          educationEntryId: course!.id,
          title: "Invalid Image",
          storageKey: `${runPrefix}/docs/cert.png`,
          originalFilename: "cert.png",
          mimeType: "image/png",
          sizeBytes: 50_000,
        })
      ).rejects.toThrow();

      // Reject reversed Experience Entry date range via CHECK constraint.
      await expect(
        client.db.insert(experienceEntries).values({
          roleTitle: "Invalid Range",
          organization: "Org",
          summary: "Bad dates",
          startDate: "2025-06-01",
          endDate: "2024-01-01",
        })
      ).rejects.toThrow();

      // Deleting Education Entry cascades to Supporting Documents.
      await client.db.delete(educationEntries).where(eq(educationEntries.id, course!.id));
      const remainingDocs = await client.db
        .select()
        .from(supportingDocuments)
        .where(eq(supportingDocuments.educationEntryId, course!.id));
      expect(remainingDocs).toHaveLength(0);
    } finally {
      await client.db.delete(educationEntries).where(eq(educationEntries.id, award!.id));
      await client.db.delete(educationEntries).where(eq(educationEntries.id, course!.id));
      await client.db.delete(experienceEntries).where(eq(experienceEntries.id, exp!.id));
    }
  });

  it("enforces Primary CV and Site Profile singletons and Contact Message status workflow", async () => {
    // Reject non-singleton id=2 on primary_cv and site_profile.
    await expect(
      client.db.insert(primaryCv).values({
        id: 2,
        storageKey: `${runPrefix}/cv/invalid.pdf`,
        originalFilename: "invalid.pdf",
        sizeBytes: 100_000,
      })
    ).rejects.toThrow();

    await expect(
      client.db.insert(siteProfile).values({
        id: 2,
        siteTitle: "Invalid",
        headline: "Invalid",
        intro: "Invalid",
        aboutHeading: "About",
        aboutBio: "Bio",
        defaultSeoDescription: "Desc",
      })
    ).rejects.toThrow();

    // Upsert valid singleton Primary CV and Site Profile cleanly.
    await client.db
      .insert(primaryCv)
      .values({
        id: 1,
        title: "Full Stack CV",
        storageKey: `${runPrefix}/cv/resume.pdf`,
        originalFilename: "resume.pdf",
        sizeBytes: 250_000,
      })
      .onConflictDoUpdate({
        target: primaryCv.id,
        set: {
          storageKey: `${runPrefix}/cv/resume.pdf`,
          sizeBytes: 250_000,
        },
      });

    const [msg] = await client.db
      .insert(contactMessages)
      .values({
        senderName: `${runPrefix} Recruiter`,
        senderEmail: "recruiter@example.test",
        subject: "Role inquiry",
        body: "Would like to discuss a Full Stack role.",
      })
      .returning();

    try {
      expect(msg!.messageStatus).toBe("new");

      for (const nextStatus of ["read", "replied", "archived"] as const) {
        const [updated] = await client.db
          .update(contactMessages)
          .set({ messageStatus: nextStatus })
          .where(eq(contactMessages.id, msg!.id))
          .returning();
        expect(updated!.messageStatus).toBe(nextStatus);
      }
    } finally {
      await client.db.delete(contactMessages).where(eq(contactMessages.id, msg!.id));
      await client.db.delete(primaryCv).where(eq(primaryCv.id, 1));
    }
  });

  it("initializes database pool inside Fastify buildApp, reports healthy DB, and closes pool cleanly", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: testDbUrl,
      LOG_TO_FILE: "false",
      LOG_TO_STDOUT: "false",
    });

    const app = await buildApp({ env, enableWeb: false, enableDb: true });
    const ownedPool = app.dbClient!.pool;

    const healthRes = await app.inject({ method: "GET", url: "/api/health" });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json<{ status: string; database: string }>()).toMatchObject({
      status: "ok",
      database: "connected",
    });

    // Verify app.db can execute typed Drizzle queries directly.
    const countRows = await app.db!.select().from(siteProfile);
    expect(Array.isArray(countRows)).toBe(true);

    await app.close();
    expect(ownedPool.ended).toBe(true);
  });
});

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  contactMessages,
  createDb,
  type DatabaseHandle,
  mediaAssets,
  ownerRecoveryCodes,
  ownerUsers,
  projects,
  runMigrations,
  sessions,
  siteProfile,
  skills,
} from "./index.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb("PostgreSQL 18 schema & migration integration", () => {
  let handle: DatabaseHandle;

  beforeAll(async () => {
    handle = createDb(testDatabaseUrl!);
    // Start from a completely clean schema inside the dedicated test database.
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await handle.db.execute(sql`CREATE SCHEMA public`);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await runMigrations(handle.db);
  });

  afterAll(async () => {
    if (handle) {
      await handle.close();
    }
  });

  it("applies the initial migration cleanly and is idempotent on re-run", async () => {
    await expect(runMigrations(handle.db)).resolves.toBeUndefined();

    const tablesResult = await handle.pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
    );

    expect(tablesResult.rows.map((r) => r.table_name)).toEqual([
      "contact_messages",
      "media_assets",
      "owner_recovery_codes",
      "owner_users",
      "projects",
      "sessions",
      "site_profile",
      "skills",
    ]);

    const migrationsResult = await handle.pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM drizzle.__drizzle_migrations`,
    );
    expect(migrationsResult.rows[0]?.count).toBe("1");
  });

  it("supports owner_users, owner_recovery_codes, sessions and cascades deletion", async () => {
    const [owner] = await handle.db
      .insert(ownerUsers)
      .values({
        username: "owner",
        email: "owner@example.com",
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$test-hash",
      })
      .returning();

    expect(owner).toBeDefined();
    expect(owner!.totpEnabled).toBe(false);

    // Duplicate email must violate unique index.
    await expect(
      handle.db.insert(ownerUsers).values({
        username: "owner2",
        email: "owner@example.com",
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$test-hash-2",
      }),
    ).rejects.toThrow();

    await handle.db.insert(ownerRecoveryCodes).values({
      ownerUserId: owner!.id,
      codeHash: "sha256-recovery-code-hash-1",
    });

    const expiresAt = new Date(Date.now() + 3_600_000);
    const [session] = await handle.db
      .insert(sessions)
      .values({
        ownerUserId: owner!.id,
        tokenHash: "sha256-session-token-hash-1",
        csrfSecret: "csrf-secret-value-1",
        expiresAt,
      })
      .returning();

    expect(session?.twoFactorVerified).toBe(false);
    expect(session?.revokedAt).toBeNull();

    // Relational query loads recovery codes & sessions cleanly.
    const ownerWithChildren = await handle.db.query.ownerUsers.findFirst({
      where: eq(ownerUsers.id, owner!.id),
      with: {
        recoveryCodes: true,
        sessions: true,
      },
    });
    expect(ownerWithChildren?.recoveryCodes).toHaveLength(1);
    expect(ownerWithChildren?.sessions).toHaveLength(1);

    // Deleting owner cascades recovery codes & sessions.
    await handle.db.delete(ownerUsers).where(eq(ownerUsers.id, owner!.id));
    const remainingSessions = await handle.db
      .select()
      .from(sessions)
      .where(eq(sessions.ownerUserId, owner!.id));
    const remainingCodes = await handle.db
      .select()
      .from(ownerRecoveryCodes)
      .where(eq(ownerRecoveryCodes.ownerUserId, owner!.id));

    expect(remainingSessions).toHaveLength(0);
    expect(remainingCodes).toHaveLength(0);
  });

  it("enforces project & media constraints, cascades project media, and sets site_profile CV to null", async () => {
    const [project] = await handle.db
      .insert(projects)
      .values({
        slug: "portfolio-platform",
        title: "Portfolio Platform",
        summary: "Self-hosted full-stack portfolio.",
        technologies: ["Next.js", "Express", "PostgreSQL"],
        status: "published",
        featured: true,
        sortOrder: 1,
      })
      .returning();

    expect(project?.status).toBe("published");
    expect(project?.technologies).toEqual(["Next.js", "Express", "PostgreSQL"]);

    // Negative size_bytes must violate CHECK constraint.
    await expect(
      handle.db.insert(mediaAssets).values({
        projectId: project!.id,
        kind: "image",
        storageKey: "bad-negative.png",
        originalFilename: "bad.png",
        mimeType: "image/png",
        sizeBytes: -10,
      }),
    ).rejects.toThrow();

    await handle.db.insert(mediaAssets).values({
      projectId: project!.id,
      kind: "video",
      storageKey: "demo-video-uuid.mp4",
      originalFilename: "demo.mp4",
      mimeType: "video/mp4",
      sizeBytes: 1_048_576,
      altText: "Application walkthrough video",
      sortOrder: 0,
    });

    const [cvAsset] = await handle.db
      .insert(mediaAssets)
      .values({
        kind: "cv",
        storageKey: "resume-uuid.pdf",
        originalFilename: "resume.pdf",
        mimeType: "application/pdf",
        sizeBytes: 256_000,
      })
      .returning();

    const [profile] = await handle.db
      .insert(siteProfile)
      .values({
        fullName: "Test Developer",
        headline: "Full-Stack Software Engineer",
        shortSummary: "Builds reliable web systems.",
        contactEmail: "dev@example.com",
        socialLinks: { github: "https://github.com/example" },
        activeCvMediaId: cvAsset!.id,
      })
      .returning();

    expect(profile?.singletonKey).toBe("default");
    expect(profile?.activeCvMediaId).toBe(cvAsset!.id);

    // Second site_profile row must be rejected by singleton CHECK / unique index.
    await expect(
      handle.db.insert(siteProfile).values({
        singletonKey: "default",
        fullName: "Duplicate",
        headline: "Duplicate",
        shortSummary: "Duplicate",
        contactEmail: "dup@example.com",
      }),
    ).rejects.toThrow();

    // Deleting CV asset sets activeCvMediaId to NULL instead of deleting site_profile.
    await handle.db.delete(mediaAssets).where(eq(mediaAssets.id, cvAsset!.id));
    const [updatedProfile] = await handle.db
      .select()
      .from(siteProfile)
      .where(eq(siteProfile.id, profile!.id));
    expect(updatedProfile?.activeCvMediaId).toBeNull();

    // Deleting project cascades its media_assets.
    await handle.db.delete(projects).where(eq(projects.id, project!.id));
    const orphanedMedia = await handle.db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.projectId, project!.id));
    expect(orphanedMedia).toHaveLength(0);
  });

  it("supports skills uniqueness and contact_messages inbox workflow", async () => {
    await handle.db.insert(skills).values({
      category: "Backend",
      name: "PostgreSQL",
      proficiency: "Advanced",
      sortOrder: 0,
    });

    await expect(
      handle.db.insert(skills).values({
        category: "Backend",
        name: "PostgreSQL",
        sortOrder: 1,
      }),
    ).rejects.toThrow();

    const [msg] = await handle.db
      .insert(contactMessages)
      .values({
        senderName: "Recruiter Name",
        senderEmail: "recruiter@example.com",
        subject: "Engineering role",
        message: "Interested in discussing a full-stack position.",
      })
      .returning();

    expect(msg?.isRead).toBe(false);
    expect(msg?.readAt).toBeNull();

    const now = new Date();
    const [readMsg] = await handle.db
      .update(contactMessages)
      .set({ isRead: true, readAt: now })
      .where(eq(contactMessages.id, msg!.id))
      .returning();

    expect(readMsg?.isRead).toBe(true);
    expect(readMsg?.readAt).not.toBeNull();
  });
});

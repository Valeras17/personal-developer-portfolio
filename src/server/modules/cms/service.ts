import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { AppDatabase } from "../../db/client.js";
import {
  contactMessages,
  educationEntries,
  experienceEntries,
  primaryCv,
  projectAssets,
  projectCategories,
  projectPresentations,
  projects,
  projectSkills,
  siteProfile,
  skills,
  supportingDocuments,
  type EducationEntry,
  type EducationEntryType,
  type ExperienceEntry,
  type Project,
  type ProjectCategory,
  type PublicationStatus,
  type SiteProfile,
  type Skill,
} from "../../db/schema.js";
import {
  MEDIA_QUOTA_ADVISORY_LOCK_KEY,
  toPublicAssetMetadata,
  toPublicPresentationMetadata,
  toPublicPrimaryCvMetadata,
  toPublicSupportingDocumentMetadata,
  type PrivateMediaStorage,
} from "../media/index.js";
import { CmsError, type CmsOverviewCounts } from "./types.js";

/**
 * Translates PostgreSQL constraint errors into sanitized HTTP domain errors without
 * leaking raw SQL or bound parameters.
 */
function rethrowMappedPgError(error: unknown, conflictMessage: string): never {
  if (error instanceof CmsError) {
    throw error;
  }
  const pgCode =
    (error as { code?: unknown; cause?: { code?: unknown } })?.code ??
    (error as { cause?: { code?: unknown } })?.cause?.code;

  if (pgCode === "23505") {
    throw new CmsError(409, "CONFLICT", conflictMessage);
  }
  if (pgCode === "23503") {
    throw new CmsError(400, "INVALID_REFERENCE", "Referenced resource does not exist");
  }
  if (pgCode === "23514") {
    throw new CmsError(400, "CONSTRAINT_VIOLATION", "Submitted data violates domain constraints");
  }
  throw error;
}

/**
 * Safely deletes collected storage keys AFTER the parent DB transaction commits,
 * logging sanitized warnings (never paths or keys) if a single file unlink fails.
 */
async function cleanupDeletedMediaFiles(
  storage: PrivateMediaStorage,
  storageKeys: readonly string[],
  logger?: FastifyBaseLogger
): Promise<void> {
  for (const key of storageKeys) {
    try {
      await storage.deleteStoredFile(key);
    } catch {
      logger?.warn(
        { event: "media_post_delete_cleanup_failed" },
        "Failed to unlink an orphaned media file after parent record deletion"
      );
    }
  }
}

// =========================================================================
// Overview
// =========================================================================

export async function getCmsOverview(db: AppDatabase): Promise<CmsOverviewCounts> {
  const [
    projectRows,
    categoryRows,
    skillRows,
    experienceRows,
    educationRows,
    cvRows,
    profileRows,
    messageRows,
  ] = await Promise.all([
    db.select({ status: projects.publicationStatus }).from(projects),
    db.select({ id: projectCategories.id }).from(projectCategories),
    db.select({ id: skills.id }).from(skills),
    db.select({ status: experienceEntries.publicationStatus }).from(experienceEntries),
    db.select({ status: educationEntries.publicationStatus }).from(educationEntries),
    db.select({ id: primaryCv.id }).from(primaryCv).limit(1),
    db.select({ id: siteProfile.id }).from(siteProfile).limit(1),
    db.select({ status: contactMessages.messageStatus }).from(contactMessages),
  ]);

  const countStatus = <T extends { status: PublicationStatus }>(rows: T[]) => {
    let published = 0;
    let draft = 0;
    for (const r of rows) {
      if (r.status === "published") published += 1;
      else draft += 1;
    }
    return { total: rows.length, published, draft };
  };

  return {
    projects: countStatus(projectRows),
    projectCategories: categoryRows.length,
    skills: skillRows.length,
    experienceEntries: countStatus(experienceRows),
    educationEntries: countStatus(educationRows),
    hasPrimaryCv: cvRows.length > 0,
    hasSiteProfile: profileRows.length > 0,
    contactMessages: {
      total: messageRows.length,
      newCount: messageRows.filter((m) => m.status === "new").length,
    },
  };
}

// =========================================================================
// Project Categories (Auxiliary Lookup — No Publication Status)
// =========================================================================

export async function listProjectCategories(db: AppDatabase): Promise<ProjectCategory[]> {
  return db
    .select()
    .from(projectCategories)
    .orderBy(asc(projectCategories.sortOrder), asc(projectCategories.name));
}

export async function createProjectCategory(
  db: AppDatabase,
  input: {
    slug: string;
    name: string;
    description?: string | null | undefined;
    sortOrder?: number | undefined;
  }
): Promise<ProjectCategory> {
  try {
    const [created] = await db
      .insert(projectCategories)
      .values({
        slug: input.slug,
        name: input.name,
        description: input.description ?? null,
        sortOrder: input.sortOrder ?? 0,
      })
      .returning();
    if (!created) throw new Error("Failed to create project category");
    return created;
  } catch (error) {
    rethrowMappedPgError(error, "A project category with this slug or name already exists");
  }
}

export async function updateProjectCategory(
  db: AppDatabase,
  id: string,
  patch: {
    slug?: string | undefined;
    name?: string | undefined;
    description?: string | null | undefined;
    sortOrder?: number | undefined;
  }
): Promise<ProjectCategory | null> {
  const values: Partial<typeof projectCategories.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.slug !== undefined) values.slug = patch.slug;
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.description !== undefined) values.description = patch.description;
  if (patch.sortOrder !== undefined) values.sortOrder = patch.sortOrder;

  try {
    const [updated] = await db
      .update(projectCategories)
      .set(values)
      .where(eq(projectCategories.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    rethrowMappedPgError(error, "A project category with this slug or name already exists");
  }
}

export async function deleteProjectCategory(db: AppDatabase, id: string): Promise<boolean> {
  const [deleted] = await db
    .delete(projectCategories)
    .where(eq(projectCategories.id, id))
    .returning({ id: projectCategories.id });
  return Boolean(deleted);
}

// =========================================================================
// Skills (Auxiliary Lookup — No Publication Status)
// =========================================================================

export async function listSkills(db: AppDatabase): Promise<Skill[]> {
  return db
    .select()
    .from(skills)
    .orderBy(asc(skills.groupName), asc(skills.sortOrder), asc(skills.name));
}

export async function createSkill(
  db: AppDatabase,
  input: {
    slug: string;
    name: string;
    groupName?: string | null | undefined;
    sortOrder?: number | undefined;
  }
): Promise<Skill> {
  try {
    const [created] = await db
      .insert(skills)
      .values({
        slug: input.slug,
        name: input.name,
        groupName: input.groupName ?? null,
        sortOrder: input.sortOrder ?? 0,
      })
      .returning();
    if (!created) throw new Error("Failed to create skill");
    return created;
  } catch (error) {
    rethrowMappedPgError(error, "A skill with this slug or name already exists");
  }
}

export async function updateSkill(
  db: AppDatabase,
  id: string,
  patch: {
    slug?: string | undefined;
    name?: string | undefined;
    groupName?: string | null | undefined;
    sortOrder?: number | undefined;
  }
): Promise<Skill | null> {
  const values: Partial<typeof skills.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.slug !== undefined) values.slug = patch.slug;
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.groupName !== undefined) values.groupName = patch.groupName;
  if (patch.sortOrder !== undefined) values.sortOrder = patch.sortOrder;

  try {
    const [updated] = await db
      .update(skills)
      .set(values)
      .where(eq(skills.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    rethrowMappedPgError(error, "A skill with this slug or name already exists");
  }
}

export async function deleteSkill(db: AppDatabase, id: string): Promise<boolean> {
  const [deleted] = await db
    .delete(skills)
    .where(eq(skills.id, id))
    .returning({ id: skills.id });
  return Boolean(deleted);
}

// =========================================================================
// Projects (Standalone Collection with Publication Status & Media Relations)
// =========================================================================

export interface AdminProjectDetail extends Project {
  category: Pick<ProjectCategory, "id" | "slug" | "name"> | null;
  skills: Array<Pick<Skill, "id" | "slug" | "name" | "groupName">>;
  assets: ReturnType<typeof toPublicAssetMetadata>[];
  presentations: ReturnType<typeof toPublicPresentationMetadata>[];
}

async function hydrateProjects(
  db: AppDatabase,
  rows: Project[]
): Promise<AdminProjectDetail[]> {
  if (rows.length === 0) return [];
  const projectIds = rows.map((p) => p.id);
  const categoryIds = Array.from(
    new Set(rows.map((p) => p.categoryId).filter((id): id is string => Boolean(id)))
  );

  const [categoryRows, skillLinks, assetRows, presentationRows] = await Promise.all([
    categoryIds.length > 0
      ? db
          .select({
            id: projectCategories.id,
            slug: projectCategories.slug,
            name: projectCategories.name,
          })
          .from(projectCategories)
          .where(inArray(projectCategories.id, categoryIds))
      : Promise.resolve([]),
    db
      .select({
        projectId: projectSkills.projectId,
        sortOrder: projectSkills.sortOrder,
        id: skills.id,
        slug: skills.slug,
        name: skills.name,
        groupName: skills.groupName,
      })
      .from(projectSkills)
      .innerJoin(skills, eq(projectSkills.skillId, skills.id))
      .where(inArray(projectSkills.projectId, projectIds))
      .orderBy(asc(projectSkills.sortOrder), asc(skills.name)),
    db
      .select()
      .from(projectAssets)
      .where(inArray(projectAssets.projectId, projectIds))
      .orderBy(desc(projectAssets.isCover), asc(projectAssets.sortOrder), asc(projectAssets.createdAt)),
    db
      .select()
      .from(projectPresentations)
      .where(inArray(projectPresentations.projectId, projectIds))
      .orderBy(asc(projectPresentations.sortOrder), asc(projectPresentations.createdAt)),
  ]);

  const categoryById = new Map(categoryRows.map((c) => [c.id, c]));
  const skillsByProject = new Map<string, Array<Pick<Skill, "id" | "slug" | "name" | "groupName">>>();
  for (const link of skillLinks) {
    const list = skillsByProject.get(link.projectId) ?? [];
    list.push({ id: link.id, slug: link.slug, name: link.name, groupName: link.groupName });
    skillsByProject.set(link.projectId, list);
  }

  const assetsByProject = new Map<string, ReturnType<typeof toPublicAssetMetadata>[]>();
  for (const asset of assetRows) {
    const list = assetsByProject.get(asset.projectId) ?? [];
    list.push(toPublicAssetMetadata(asset));
    assetsByProject.set(asset.projectId, list);
  }

  const presentationsByProject = new Map<string, ReturnType<typeof toPublicPresentationMetadata>[]>();
  for (const pres of presentationRows) {
    const list = presentationsByProject.get(pres.projectId) ?? [];
    list.push(toPublicPresentationMetadata(pres));
    presentationsByProject.set(pres.projectId, list);
  }

  return rows.map((row) => ({
    ...row,
    category: row.categoryId ? (categoryById.get(row.categoryId) ?? null) : null,
    skills: skillsByProject.get(row.id) ?? [],
    assets: assetsByProject.get(row.id) ?? [],
    presentations: presentationsByProject.get(row.id) ?? [],
  }));
}

export async function listProjects(
  db: AppDatabase,
  filter?: { status?: PublicationStatus | undefined }
): Promise<AdminProjectDetail[]> {
  const rows = filter?.status
    ? await db
        .select()
        .from(projects)
        .where(eq(projects.publicationStatus, filter.status))
        .orderBy(asc(projects.sortOrder), desc(projects.updatedAt))
    : await db
        .select()
        .from(projects)
        .orderBy(asc(projects.sortOrder), desc(projects.updatedAt));

  return hydrateProjects(db, rows);
}

export async function getProjectById(
  db: AppDatabase,
  id: string
): Promise<AdminProjectDetail | null> {
  const [row] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!row) return null;
  const [hydrated] = await hydrateProjects(db, [row]);
  return hydrated ?? null;
}

export async function createProject(
  db: AppDatabase,
  input: {
    slug: string;
    title: string;
    summary: string;
    description: string;
    categoryId?: string | null | undefined;
    skillIds?: string[] | undefined;
    publicationStatus?: PublicationStatus | undefined;
    githubUrl?: string | null | undefined;
    liveDemoUrl?: string | null | undefined;
    seoTitle?: string | null | undefined;
    seoDescription?: string | null | undefined;
    featured?: boolean | undefined;
    sortOrder?: number | undefined;
  }
): Promise<AdminProjectDetail> {
  const dedupedSkillIds = Array.from(new Set(input.skillIds ?? []));
  const status: PublicationStatus = input.publicationStatus ?? "draft";

  try {
    const createdId = await db.transaction(async (tx) => {
      if (input.categoryId) {
        const [cat] = await tx
          .select({ id: projectCategories.id })
          .from(projectCategories)
          .where(eq(projectCategories.id, input.categoryId))
          .limit(1);
        if (!cat) {
          throw new CmsError(400, "INVALID_CATEGORY", "Selected project category does not exist");
        }
      }

      if (dedupedSkillIds.length > 0) {
        const foundSkills = await tx
          .select({ id: skills.id })
          .from(skills)
          .where(inArray(skills.id, dedupedSkillIds));
        if (foundSkills.length !== dedupedSkillIds.length) {
          throw new CmsError(400, "INVALID_SKILLS", "One or more selected skills do not exist");
        }
      }

      const now = new Date();
      const [inserted] = await tx
        .insert(projects)
        .values({
          slug: input.slug,
          title: input.title,
          summary: input.summary,
          description: input.description,
          categoryId: input.categoryId ?? null,
          publicationStatus: status,
          publishedAt: status === "published" ? now : null,
          githubUrl: input.githubUrl ?? null,
          liveDemoUrl: input.liveDemoUrl ?? null,
          seoTitle: input.seoTitle ?? null,
          seoDescription: input.seoDescription ?? null,
          featured: Boolean(input.featured),
          sortOrder: input.sortOrder ?? 0,
        })
        .returning({ id: projects.id });

      if (!inserted) throw new Error("Failed to create project");

      if (dedupedSkillIds.length > 0) {
        await tx.insert(projectSkills).values(
          dedupedSkillIds.map((skillId, idx) => ({
            projectId: inserted.id,
            skillId,
            sortOrder: idx,
          }))
        );
      }

      return inserted.id;
    });

    const hydrated = await getProjectById(db, createdId);
    if (!hydrated) throw new Error("Failed to load created project");
    return hydrated;
  } catch (error) {
    rethrowMappedPgError(error, "A project with this slug already exists");
  }
}

export async function updateProject(
  db: AppDatabase,
  id: string,
  patch: {
    slug?: string | undefined;
    title?: string | undefined;
    summary?: string | undefined;
    description?: string | undefined;
    categoryId?: string | null | undefined;
    skillIds?: string[] | undefined;
    publicationStatus?: PublicationStatus | undefined;
    githubUrl?: string | null | undefined;
    liveDemoUrl?: string | null | undefined;
    seoTitle?: string | null | undefined;
    seoDescription?: string | null | undefined;
    featured?: boolean | undefined;
    sortOrder?: number | undefined;
  }
): Promise<AdminProjectDetail | null> {
  try {
    const updatedId = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(projects)
        .where(eq(projects.id, id))
        .limit(1);
      if (!existing) return null;

      if (patch.categoryId) {
        const [cat] = await tx
          .select({ id: projectCategories.id })
          .from(projectCategories)
          .where(eq(projectCategories.id, patch.categoryId))
          .limit(1);
        if (!cat) {
          throw new CmsError(400, "INVALID_CATEGORY", "Selected project category does not exist");
        }
      }

      const now = new Date();
      const values: Partial<typeof projects.$inferInsert> = {
        updatedAt: now,
      };
      if (patch.slug !== undefined) values.slug = patch.slug;
      if (patch.title !== undefined) values.title = patch.title;
      if (patch.summary !== undefined) values.summary = patch.summary;
      if (patch.description !== undefined) values.description = patch.description;
      if (patch.categoryId !== undefined) values.categoryId = patch.categoryId;
      if (patch.githubUrl !== undefined) values.githubUrl = patch.githubUrl;
      if (patch.liveDemoUrl !== undefined) values.liveDemoUrl = patch.liveDemoUrl;
      if (patch.seoTitle !== undefined) values.seoTitle = patch.seoTitle;
      if (patch.seoDescription !== undefined) values.seoDescription = patch.seoDescription;
      if (patch.featured !== undefined) values.featured = patch.featured;
      if (patch.sortOrder !== undefined) values.sortOrder = patch.sortOrder;
      if (patch.publicationStatus !== undefined) {
        values.publicationStatus = patch.publicationStatus;
        if (patch.publicationStatus === "published" && !existing.publishedAt) {
          values.publishedAt = now;
        }
      }

      await tx.update(projects).set(values).where(eq(projects.id, id));

      if (patch.skillIds !== undefined) {
        const dedupedSkillIds = Array.from(new Set(patch.skillIds));
        if (dedupedSkillIds.length > 0) {
          const foundSkills = await tx
            .select({ id: skills.id })
            .from(skills)
            .where(inArray(skills.id, dedupedSkillIds));
          if (foundSkills.length !== dedupedSkillIds.length) {
            throw new CmsError(400, "INVALID_SKILLS", "One or more selected skills do not exist");
          }
        }
        await tx.delete(projectSkills).where(eq(projectSkills.projectId, id));
        if (dedupedSkillIds.length > 0) {
          await tx.insert(projectSkills).values(
            dedupedSkillIds.map((skillId, idx) => ({
              projectId: id,
              skillId,
              sortOrder: idx,
            }))
          );
        }
      }

      return id;
    });

    if (!updatedId) return null;
    return getProjectById(db, updatedId);
  } catch (error) {
    rethrowMappedPgError(error, "A project with this slug already exists");
  }
}

export async function setProjectPublicationStatus(
  db: AppDatabase,
  id: string,
  status: PublicationStatus
): Promise<AdminProjectDetail | null> {
  return updateProject(db, id, { publicationStatus: status });
}

/**
 * Deletes a `Project` safely with cascading media file cleanup:
 * 1. Acquires the media advisory lock so no concurrent upload can attach new files mid-delete.
 * 2. Collects all child `project_assets` & `project_presentations` `storageKey`s before DB deletion.
 * 3. Deletes the `Project` row (cascading child DB rows via FK) and commits.
 * 4. Safely removes all collected files from private disk storage AFTER the DB transaction commits.
 */
export async function deleteProject(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  id: string,
  logger?: FastifyBaseLogger
): Promise<boolean> {
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${MEDIA_QUOTA_ADVISORY_LOCK_KEY})`);

    const [existing] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, id))
      .limit(1);
    if (!existing) {
      return { deleted: false, storageKeys: [] as string[] };
    }

    const [assetKeys, presentationKeys] = await Promise.all([
      tx
        .select({ storageKey: projectAssets.storageKey })
        .from(projectAssets)
        .where(eq(projectAssets.projectId, id)),
      tx
        .select({ storageKey: projectPresentations.storageKey })
        .from(projectPresentations)
        .where(eq(projectPresentations.projectId, id)),
    ]);

    await tx.delete(projects).where(eq(projects.id, id));

    return {
      deleted: true,
      storageKeys: [
        ...assetKeys.map((r) => r.storageKey),
        ...presentationKeys.map((r) => r.storageKey),
      ],
    };
  });

  if (!result.deleted) {
    return false;
  }

  await cleanupDeletedMediaFiles(storage, result.storageKeys, logger);
  return true;
}

// =========================================================================
// Experience Entries (Standalone Collection with Publication Status)
// =========================================================================

export async function listExperienceEntries(
  db: AppDatabase,
  filter?: { status?: PublicationStatus | undefined }
): Promise<ExperienceEntry[]> {
  if (filter?.status) {
    return db
      .select()
      .from(experienceEntries)
      .where(eq(experienceEntries.publicationStatus, filter.status))
      .orderBy(asc(experienceEntries.sortOrder), desc(experienceEntries.startDate));
  }
  return db
    .select()
    .from(experienceEntries)
    .orderBy(asc(experienceEntries.sortOrder), desc(experienceEntries.startDate));
}

export async function getExperienceEntryById(
  db: AppDatabase,
  id: string
): Promise<ExperienceEntry | null> {
  const [row] = await db
    .select()
    .from(experienceEntries)
    .where(eq(experienceEntries.id, id))
    .limit(1);
  return row ?? null;
}

export async function createExperienceEntry(
  db: AppDatabase,
  input: {
    roleTitle: string;
    organization: string;
    location?: string | null | undefined;
    summary: string;
    startDate: string;
    endDate?: string | null | undefined;
    publicationStatus?: PublicationStatus | undefined;
    sortOrder?: number | undefined;
  }
): Promise<ExperienceEntry> {
  try {
    const [created] = await db
      .insert(experienceEntries)
      .values({
        roleTitle: input.roleTitle,
        organization: input.organization,
        location: input.location ?? null,
        summary: input.summary,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        publicationStatus: input.publicationStatus ?? "draft",
        sortOrder: input.sortOrder ?? 0,
      })
      .returning();
    if (!created) throw new Error("Failed to create experience entry");
    return created;
  } catch (error) {
    rethrowMappedPgError(error, "Experience entry conflict");
  }
}

export async function updateExperienceEntry(
  db: AppDatabase,
  id: string,
  patch: {
    roleTitle?: string | undefined;
    organization?: string | undefined;
    location?: string | null | undefined;
    summary?: string | undefined;
    startDate?: string | undefined;
    endDate?: string | null | undefined;
    publicationStatus?: PublicationStatus | undefined;
    sortOrder?: number | undefined;
  }
): Promise<ExperienceEntry | null> {
  const [existing] = await db
    .select()
    .from(experienceEntries)
    .where(eq(experienceEntries.id, id))
    .limit(1);
  if (!existing) return null;

  const effectiveStart = patch.startDate ?? existing.startDate;
  const effectiveEnd = patch.endDate !== undefined ? patch.endDate : existing.endDate;
  if (effectiveEnd && effectiveEnd < effectiveStart) {
    throw new CmsError(400, "INVALID_DATE_RANGE", "endDate must be on or after startDate");
  }

  const values: Partial<typeof experienceEntries.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.roleTitle !== undefined) values.roleTitle = patch.roleTitle;
  if (patch.organization !== undefined) values.organization = patch.organization;
  if (patch.location !== undefined) values.location = patch.location;
  if (patch.summary !== undefined) values.summary = patch.summary;
  if (patch.startDate !== undefined) values.startDate = patch.startDate;
  if (patch.endDate !== undefined) values.endDate = patch.endDate;
  if (patch.publicationStatus !== undefined) values.publicationStatus = patch.publicationStatus;
  if (patch.sortOrder !== undefined) values.sortOrder = patch.sortOrder;

  try {
    const [updated] = await db
      .update(experienceEntries)
      .set(values)
      .where(eq(experienceEntries.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    rethrowMappedPgError(error, "Experience entry conflict");
  }
}

export async function deleteExperienceEntry(db: AppDatabase, id: string): Promise<boolean> {
  const [deleted] = await db
    .delete(experienceEntries)
    .where(eq(experienceEntries.id, id))
    .returning({ id: experienceEntries.id });
  return Boolean(deleted);
}

// =========================================================================
// Education Entries (Standalone Collection with Supporting Document PDFs)
// =========================================================================

export interface AdminEducationDetail extends EducationEntry {
  supportingDocuments: ReturnType<typeof toPublicSupportingDocumentMetadata>[];
}

async function hydrateEducationEntries(
  db: AppDatabase,
  rows: EducationEntry[]
): Promise<AdminEducationDetail[]> {
  if (rows.length === 0) return [];
  const entryIds = rows.map((e) => e.id);
  const docRows = await db
    .select()
    .from(supportingDocuments)
    .where(inArray(supportingDocuments.educationEntryId, entryIds))
    .orderBy(asc(supportingDocuments.sortOrder), asc(supportingDocuments.createdAt));

  const docsByEntry = new Map<string, ReturnType<typeof toPublicSupportingDocumentMetadata>[]>();
  for (const doc of docRows) {
    const list = docsByEntry.get(doc.educationEntryId) ?? [];
    list.push(toPublicSupportingDocumentMetadata(doc));
    docsByEntry.set(doc.educationEntryId, list);
  }

  return rows.map((row) => ({
    ...row,
    supportingDocuments: docsByEntry.get(row.id) ?? [],
  }));
}

export async function listEducationEntries(
  db: AppDatabase,
  filter?: { status?: PublicationStatus | undefined }
): Promise<AdminEducationDetail[]> {
  const rows = filter?.status
    ? await db
        .select()
        .from(educationEntries)
        .where(eq(educationEntries.publicationStatus, filter.status))
        .orderBy(asc(educationEntries.sortOrder), desc(educationEntries.createdAt))
    : await db
        .select()
        .from(educationEntries)
        .orderBy(asc(educationEntries.sortOrder), desc(educationEntries.createdAt));

  return hydrateEducationEntries(db, rows);
}

export async function getEducationEntryById(
  db: AppDatabase,
  id: string
): Promise<AdminEducationDetail | null> {
  const [row] = await db
    .select()
    .from(educationEntries)
    .where(eq(educationEntries.id, id))
    .limit(1);
  if (!row) return null;
  const [hydrated] = await hydrateEducationEntries(db, [row]);
  return hydrated ?? null;
}

export async function createEducationEntry(
  db: AppDatabase,
  input: {
    entryType: EducationEntryType;
    title: string;
    institution: string;
    description?: string | null | undefined;
    startDate?: string | null | undefined;
    endDate?: string | null | undefined;
    credentialUrl?: string | null | undefined;
    publicationStatus?: PublicationStatus | undefined;
    sortOrder?: number | undefined;
  }
): Promise<AdminEducationDetail> {
  try {
    const [created] = await db
      .insert(educationEntries)
      .values({
        entryType: input.entryType,
        title: input.title,
        institution: input.institution,
        description: input.description ?? null,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        credentialUrl: input.credentialUrl ?? null,
        publicationStatus: input.publicationStatus ?? "draft",
        sortOrder: input.sortOrder ?? 0,
      })
      .returning();
    if (!created) throw new Error("Failed to create education entry");
    return { ...created, supportingDocuments: [] };
  } catch (error) {
    rethrowMappedPgError(error, "Education entry conflict");
  }
}

export async function updateEducationEntry(
  db: AppDatabase,
  id: string,
  patch: {
    entryType?: EducationEntryType | undefined;
    title?: string | undefined;
    institution?: string | undefined;
    description?: string | null | undefined;
    startDate?: string | null | undefined;
    endDate?: string | null | undefined;
    credentialUrl?: string | null | undefined;
    publicationStatus?: PublicationStatus | undefined;
    sortOrder?: number | undefined;
  }
): Promise<AdminEducationDetail | null> {
  const [existing] = await db
    .select()
    .from(educationEntries)
    .where(eq(educationEntries.id, id))
    .limit(1);
  if (!existing) return null;

  const effectiveStart = patch.startDate !== undefined ? patch.startDate : existing.startDate;
  const effectiveEnd = patch.endDate !== undefined ? patch.endDate : existing.endDate;
  if (effectiveStart && effectiveEnd && effectiveEnd < effectiveStart) {
    throw new CmsError(400, "INVALID_DATE_RANGE", "endDate must be on or after startDate");
  }

  const values: Partial<typeof educationEntries.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.entryType !== undefined) values.entryType = patch.entryType;
  if (patch.title !== undefined) values.title = patch.title;
  if (patch.institution !== undefined) values.institution = patch.institution;
  if (patch.description !== undefined) values.description = patch.description;
  if (patch.startDate !== undefined) values.startDate = patch.startDate;
  if (patch.endDate !== undefined) values.endDate = patch.endDate;
  if (patch.credentialUrl !== undefined) values.credentialUrl = patch.credentialUrl;
  if (patch.publicationStatus !== undefined) values.publicationStatus = patch.publicationStatus;
  if (patch.sortOrder !== undefined) values.sortOrder = patch.sortOrder;

  try {
    await db.update(educationEntries).set(values).where(eq(educationEntries.id, id));
    return getEducationEntryById(db, id);
  } catch (error) {
    rethrowMappedPgError(error, "Education entry conflict");
  }
}

/**
 * Deletes an `Education Entry` safely with cascading Supporting Document PDF cleanup:
 * collects all child `storageKey`s under the media advisory lock before DB deletion,
 * commits the DB transaction, then removes all collected PDF files from disk.
 */
export async function deleteEducationEntry(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  id: string,
  logger?: FastifyBaseLogger
): Promise<boolean> {
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${MEDIA_QUOTA_ADVISORY_LOCK_KEY})`);

    const [existing] = await tx
      .select({ id: educationEntries.id })
      .from(educationEntries)
      .where(eq(educationEntries.id, id))
      .limit(1);
    if (!existing) {
      return { deleted: false, storageKeys: [] as string[] };
    }

    const docKeys = await tx
      .select({ storageKey: supportingDocuments.storageKey })
      .from(supportingDocuments)
      .where(eq(supportingDocuments.educationEntryId, id));

    await tx.delete(educationEntries).where(eq(educationEntries.id, id));

    return {
      deleted: true,
      storageKeys: docKeys.map((r) => r.storageKey),
    };
  });

  if (!result.deleted) {
    return false;
  }

  await cleanupDeletedMediaFiles(storage, result.storageKeys, logger);
  return true;
}

// =========================================================================
// Singleton Site Profile & Primary CV Metadata
// =========================================================================

export async function getSiteProfile(db: AppDatabase): Promise<SiteProfile | null> {
  const [row] = await db.select().from(siteProfile).where(eq(siteProfile.id, 1)).limit(1);
  return row ?? null;
}

export async function upsertSiteProfile(
  db: AppDatabase,
  input: {
    siteTitle: string;
    headline: string;
    intro: string;
    aboutHeading: string;
    aboutBio: string;
    defaultSeoDescription: string;
    githubUrl?: string | null | undefined;
    linkedinUrl?: string | null | undefined;
    contactEmail?: string | null | undefined;
  }
): Promise<SiteProfile> {
  const now = new Date();
  const [upserted] = await db
    .insert(siteProfile)
    .values({
      id: 1,
      siteTitle: input.siteTitle,
      headline: input.headline,
      intro: input.intro,
      aboutHeading: input.aboutHeading,
      aboutBio: input.aboutBio,
      defaultSeoDescription: input.defaultSeoDescription,
      githubUrl: input.githubUrl ?? null,
      linkedinUrl: input.linkedinUrl ?? null,
      contactEmail: input.contactEmail ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: siteProfile.id,
      set: {
        siteTitle: input.siteTitle,
        headline: input.headline,
        intro: input.intro,
        aboutHeading: input.aboutHeading,
        aboutBio: input.aboutBio,
        defaultSeoDescription: input.defaultSeoDescription,
        githubUrl: input.githubUrl ?? null,
        linkedinUrl: input.linkedinUrl ?? null,
        contactEmail: input.contactEmail ?? null,
        updatedAt: now,
      },
    })
    .returning();

  if (!upserted) throw new Error("Failed to save site profile");
  return upserted;
}

export async function getPrimaryCvMetadata(db: AppDatabase) {
  const [row] = await db.select().from(primaryCv).where(eq(primaryCv.id, 1)).limit(1);
  return row ? toPublicPrimaryCvMetadata(row) : null;
}

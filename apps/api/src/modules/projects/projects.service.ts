import { and, asc, desc, eq, inArray, notInArray } from "drizzle-orm";
import type {
  AdminProjectDto,
  AdminProjectsQuery,
  AssociateProjectMediaInput,
  CreateProjectInput,
  PublicMediaMetadataDto,
  PublicProjectDetailDto,
  PublicProjectsQuery,
  PublicProjectSummaryDto,
  UpdateProjectInput,
} from "@portfolio/shared";
import type { AppDatabase } from "../../db/client.js";
import { isPgUniqueViolation } from "../../db/pg-errors.js";
import { mediaAssets, projects, siteProfile } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";

export interface ProjectMediaFileCleaner {
  deleteFile(storageKey: string): Promise<void>;
}

export class ProjectsService {
  private readonly db: AppDatabase;
  private readonly mediaStorage?: ProjectMediaFileCleaner;

  constructor(db: AppDatabase, mediaStorage?: ProjectMediaFileCleaner) {
    this.db = db;
    this.mediaStorage = mediaStorage;
  }

  /**
   * Batch-loads public-safe media metadata for a list of projects in a single SQL query
   * (zero N+1 queries) and explicitly excludes internal storageKey / filesystem paths.
   */
  private async fetchPublicMediaByProjectIds(
    projectIds: string[],
  ): Promise<Map<string, PublicMediaMetadataDto[]>> {
    const mediaMap = new Map<string, PublicMediaMetadataDto[]>();
    if (projectIds.length === 0) {
      return mediaMap;
    }

    const rows = await this.db
      .select({
        id: mediaAssets.id,
        projectId: mediaAssets.projectId,
        kind: mediaAssets.kind,
        originalFilename: mediaAssets.originalFilename,
        mimeType: mediaAssets.mimeType,
        sizeBytes: mediaAssets.sizeBytes,
        altText: mediaAssets.altText,
        caption: mediaAssets.caption,
        sortOrder: mediaAssets.sortOrder,
      })
      .from(mediaAssets)
      .where(inArray(mediaAssets.projectId, projectIds))
      .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.createdAt));

    for (const row of rows) {
      if (!row.projectId) continue;
      const dto: PublicMediaMetadataDto = {
        id: row.id,
        kind: row.kind,
        originalFilename: row.originalFilename,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        altText: row.altText,
        caption: row.caption,
        sortOrder: row.sortOrder,
      };
      const list = mediaMap.get(row.projectId);
      if (list) {
        list.push(dto);
      } else {
        mediaMap.set(row.projectId, [dto]);
      }
    }

    return mediaMap;
  }

  private toPublicSummary(
    row: typeof projects.$inferSelect,
    media: PublicMediaMetadataDto[],
  ): PublicProjectSummaryDto {
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      technologies: row.technologies,
      repoUrl: row.repoUrl ?? null,
      liveUrl: row.liveUrl ?? null,
      featured: row.featured,
      sortOrder: row.sortOrder,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      media,
    };
  }

  private toPublicDetail(
    row: typeof projects.$inferSelect,
    media: PublicMediaMetadataDto[],
  ): PublicProjectDetailDto {
    return {
      ...this.toPublicSummary(row, media),
      purpose: row.purpose,
      challenges: row.challenges,
      implementation: row.implementation,
    };
  }

  private toAdminDto(
    row: typeof projects.$inferSelect,
    media: PublicMediaMetadataDto[],
  ): AdminProjectDto {
    return {
      ...this.toPublicDetail(row, media),
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // ---------------------------------------------------------------------------
  // Public Read Endpoints (Published Only)
  // ---------------------------------------------------------------------------

  public async listPublicProjects(
    query: Partial<PublicProjectsQuery> = {},
  ): Promise<PublicProjectSummaryDto[]> {
    const conditions = [eq(projects.status, "published")];
    if (query.featured !== undefined) {
      conditions.push(eq(projects.featured, query.featured));
    }

    const rows = await this.db
      .select()
      .from(projects)
      .where(and(...conditions))
      .orderBy(
        desc(projects.featured),
        asc(projects.sortOrder),
        desc(projects.publishedAt),
        asc(projects.title),
      );

    const filteredRows = query.technology
      ? rows.filter((row) =>
          row.technologies.some((tech) => tech.toLowerCase() === query.technology!.toLowerCase()),
        )
      : rows;

    const mediaMap = await this.fetchPublicMediaByProjectIds(filteredRows.map((r) => r.id));

    return filteredRows.map((row) => this.toPublicSummary(row, mediaMap.get(row.id) ?? []));
  }

  public async getPublicProjectBySlug(slug: string): Promise<PublicProjectDetailDto> {
    const rows = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.slug, slug), eq(projects.status, "published")))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Project not found.");
    }

    const mediaMap = await this.fetchPublicMediaByProjectIds([row.id]);
    return this.toPublicDetail(row, mediaMap.get(row.id) ?? []);
  }

  // ---------------------------------------------------------------------------
  // Owner-Only Admin CRUD Endpoints
  // ---------------------------------------------------------------------------

  public async listAdminProjects(query: AdminProjectsQuery = {}): Promise<AdminProjectDto[]> {
    const baseQuery = this.db.select().from(projects);
    const rows = query.status
      ? await baseQuery
          .where(eq(projects.status, query.status))
          .orderBy(asc(projects.sortOrder), desc(projects.updatedAt), asc(projects.title))
      : await baseQuery.orderBy(
          asc(projects.sortOrder),
          desc(projects.updatedAt),
          asc(projects.title),
        );

    const mediaMap = await this.fetchPublicMediaByProjectIds(rows.map((r) => r.id));
    return rows.map((row) => this.toAdminDto(row, mediaMap.get(row.id) ?? []));
  }

  public async getAdminProjectById(id: string): Promise<AdminProjectDto> {
    const rows = await this.db.select().from(projects).where(eq(projects.id, id)).limit(1);
    const row = rows[0];
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Project not found.");
    }

    const mediaMap = await this.fetchPublicMediaByProjectIds([row.id]);
    return this.toAdminDto(row, mediaMap.get(row.id) ?? []);
  }

  public async createProject(input: CreateProjectInput): Promise<AdminProjectDto> {
    const now = new Date();
    const publishedAt = input.status === "published" ? now : null;

    try {
      const [created] = await this.db
        .insert(projects)
        .values({
          slug: input.slug,
          title: input.title,
          summary: input.summary,
          purpose: input.purpose,
          challenges: input.challenges,
          implementation: input.implementation,
          technologies: input.technologies,
          repoUrl: input.repoUrl ?? null,
          liveUrl: input.liveUrl ?? null,
          status: input.status,
          featured: input.featured,
          sortOrder: input.sortOrder,
          publishedAt,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!created) {
        throw new Error("Failed to create project.");
      }

      return this.toAdminDto(created, []);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new AppError(409, "DUPLICATE_SLUG", "A project with this slug already exists.");
      }
      throw error;
    }
  }

  public async updateProject(id: string, input: UpdateProjectInput): Promise<AdminProjectDto> {
    const existingRows = await this.db.select().from(projects).where(eq(projects.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Project not found.");
    }

    const now = new Date();
    const updateSet: Partial<typeof projects.$inferInsert> = {
      updatedAt: now,
    };

    if (input.slug !== undefined) updateSet.slug = input.slug;
    if (input.title !== undefined) updateSet.title = input.title;
    if (input.summary !== undefined) updateSet.summary = input.summary;
    if (input.purpose !== undefined) updateSet.purpose = input.purpose;
    if (input.challenges !== undefined) updateSet.challenges = input.challenges;
    if (input.implementation !== undefined) updateSet.implementation = input.implementation;
    if (input.technologies !== undefined) updateSet.technologies = input.technologies;
    if (input.repoUrl !== undefined) updateSet.repoUrl = input.repoUrl;
    if (input.liveUrl !== undefined) updateSet.liveUrl = input.liveUrl;
    if (input.featured !== undefined) updateSet.featured = input.featured;
    if (input.sortOrder !== undefined) updateSet.sortOrder = input.sortOrder;

    if (input.status !== undefined) {
      updateSet.status = input.status;
      if (input.status === "published" && !existing.publishedAt) {
        updateSet.publishedAt = now;
      } else if (input.status === "draft") {
        updateSet.publishedAt = null;
      }
    }

    try {
      const [updated] = await this.db
        .update(projects)
        .set(updateSet)
        .where(eq(projects.id, id))
        .returning();

      if (!updated) {
        throw new AppError(404, "NOT_FOUND", "Project not found.");
      }

      const mediaMap = await this.fetchPublicMediaByProjectIds([updated.id]);
      return this.toAdminDto(updated, mediaMap.get(updated.id) ?? []);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new AppError(409, "DUPLICATE_SLUG", "A project with this slug already exists.");
      }
      throw error;
    }
  }

  /**
   * Associates and orders existing media_assets rows for a project inside a single transaction.
   * Rejects nonexistent IDs, CV assets, or media owned by a different project.
   */
  public async associateMedia(
    projectId: string,
    input: AssociateProjectMediaInput,
  ): Promise<AdminProjectDto> {
    const uniqueMediaIds = Array.from(new Set(input.mediaIds));
    if (uniqueMediaIds.length !== input.mediaIds.length) {
      throw new AppError(400, "DUPLICATE_MEDIA_IDS", "Duplicate media IDs are not allowed.");
    }

    await this.db.transaction(async (tx) => {
      const projectRows = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);

      if (projectRows.length === 0) {
        throw new AppError(404, "NOT_FOUND", "Project not found.");
      }

      const now = new Date();

      if (uniqueMediaIds.length > 0) {
        const found = await tx
          .select({
            id: mediaAssets.id,
            projectId: mediaAssets.projectId,
            kind: mediaAssets.kind,
          })
          .from(mediaAssets)
          .where(inArray(mediaAssets.id, uniqueMediaIds));

        if (found.length !== uniqueMediaIds.length) {
          throw new AppError(
            400,
            "INVALID_MEDIA_REFERENCE",
            "One or more referenced media assets do not exist.",
          );
        }

        for (const asset of found) {
          if (asset.kind === "cv") {
            throw new AppError(
              400,
              "INVALID_MEDIA_KIND",
              "CV media assets cannot be attached to a project.",
            );
          }
          if (asset.projectId !== null && asset.projectId !== projectId) {
            throw new AppError(
              409,
              "MEDIA_ALREADY_ASSIGNED",
              "A referenced media asset belongs to another project.",
            );
          }
        }

        // Detach previously linked assets omitted from the new list
        await tx
          .update(mediaAssets)
          .set({ projectId: null, updatedAt: now })
          .where(
            and(eq(mediaAssets.projectId, projectId), notInArray(mediaAssets.id, uniqueMediaIds)),
          );

        for (let index = 0; index < uniqueMediaIds.length; index++) {
          const mediaId = uniqueMediaIds[index]!;
          await tx
            .update(mediaAssets)
            .set({ projectId, sortOrder: index, updatedAt: now })
            .where(eq(mediaAssets.id, mediaId));
        }
      } else {
        await tx
          .update(mediaAssets)
          .set({ projectId: null, updatedAt: now })
          .where(eq(mediaAssets.projectId, projectId));
      }

      await tx.update(projects).set({ updatedAt: now }).where(eq(projects.id, projectId));
    });

    return this.getAdminProjectById(projectId);
  }

  public async deleteProject(id: string): Promise<{ id: string }> {
    const result = await this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, id))
        .limit(1);

      if (existing.length === 0) {
        throw new AppError(404, "NOT_FOUND", "Project not found.");
      }

      const attachedMedia = await tx
        .select({ id: mediaAssets.id, storageKey: mediaAssets.storageKey })
        .from(mediaAssets)
        .where(eq(mediaAssets.projectId, id));

      if (attachedMedia.length > 0) {
        const [profile] = await tx
          .select({
            activeCvMediaId: siteProfile.activeCvMediaId,
            ogImageMediaId: siteProfile.ogImageMediaId,
          })
          .from(siteProfile)
          .where(eq(siteProfile.singletonKey, "default"))
          .limit(1);

        if (
          profile &&
          attachedMedia.some(
            (asset) => asset.id === profile.ogImageMediaId || asset.id === profile.activeCvMediaId,
          )
        ) {
          throw new AppError(
            409,
            "MEDIA_IN_USE",
            "Cannot delete a project while one of its media assets is assigned as the active CV or Open Graph image.",
          );
        }
      }

      const [deleted] = await tx
        .delete(projects)
        .where(eq(projects.id, id))
        .returning({ id: projects.id });

      if (!deleted) {
        throw new AppError(404, "NOT_FOUND", "Project not found.");
      }

      return {
        id: deleted.id,
        storageKeys: attachedMedia.map((asset) => asset.storageKey),
      };
    });

    if (this.mediaStorage) {
      for (const storageKey of result.storageKeys) {
        try {
          await this.mediaStorage.deleteFile(storageKey);
        } catch (error) {
          if (process.env.NODE_ENV !== "test") {
            console.warn(
              `[projects] failed to delete media file for storage key ${storageKey}:`,
              error,
            );
          }
        }
      }
    }

    return { id: result.id };
  }
}

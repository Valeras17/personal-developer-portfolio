import { and, asc, desc, eq } from "drizzle-orm";
import type {
  AdminMediaAssetDto,
  AdminMediaListQuery,
  MediaKind,
  UpdateMediaMetadataInput,
  UploadMediaFieldsInput,
} from "@portfolio/shared";
import type { AppDatabase } from "../../db/client.js";
import { mediaAssets, projects, siteProfile } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";
import { type MediaSizeLimitsBytes, validateUploadedFile } from "./magic-bytes.js";
import type { LocalMediaStorageService, ResolvedMediaFile } from "./storage.service.js";

export interface UploadedTempFileInput {
  tempFilePath: string;
  originalFilename: string;
  declaredMimeType: string;
  sizeBytes: number;
}

export interface MediaDeliveryTarget {
  id: string;
  kind: MediaKind;
  mimeType: string;
  originalFilename: string;
  isPubliclyAccessible: boolean;
  file: ResolvedMediaFile;
}

export interface MediaServiceOptions {
  sizeLimits: MediaSizeLimitsBytes;
}

export class MediaService {
  private readonly db: AppDatabase;
  private readonly storage: LocalMediaStorageService;
  private readonly sizeLimits: MediaSizeLimitsBytes;

  constructor(db: AppDatabase, storage: LocalMediaStorageService, options: MediaServiceOptions) {
    this.db = db;
    this.storage = storage;
    this.sizeLimits = options.sizeLimits;
  }

  public getMaxUploadBytes(): number {
    return Math.max(this.sizeLimits.image, this.sizeLimits.video, this.sizeLimits.document);
  }

  public getMaxDocumentBytes(): number {
    return this.sizeLimits.document;
  }

  private async getProfileMediaRefs(): Promise<{
    activeCvMediaId: string | null;
    ogImageMediaId: string | null;
    initialized: boolean;
    profileId: string | null;
  }> {
    const rows = await this.db
      .select({
        id: siteProfile.id,
        activeCvMediaId: siteProfile.activeCvMediaId,
        ogImageMediaId: siteProfile.ogImageMediaId,
      })
      .from(siteProfile)
      .where(eq(siteProfile.singletonKey, "default"))
      .limit(1);

    const row = rows[0];
    return {
      initialized: Boolean(row),
      profileId: row?.id ?? null,
      activeCvMediaId: row?.activeCvMediaId ?? null,
      ogImageMediaId: row?.ogImageMediaId ?? null,
    };
  }

  private toAdminDto(
    row: typeof mediaAssets.$inferSelect,
    refs: { activeCvMediaId: string | null; ogImageMediaId: string | null },
  ): AdminMediaAssetDto {
    return {
      id: row.id,
      kind: row.kind,
      projectId: row.projectId ?? null,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      altText: row.altText,
      caption: row.caption,
      sortOrder: row.sortOrder,
      isActiveCv: refs.activeCvMediaId === row.id,
      isOgImage: refs.ogImageMediaId === row.id,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // ---------------------------------------------------------------------------
  // Owner Media Uploads & CV Management
  // ---------------------------------------------------------------------------

  public async uploadMedia(
    file: UploadedTempFileInput,
    fields: UploadMediaFieldsInput,
  ): Promise<AdminMediaAssetDto> {
    let promotedStorageKey: string | null = null;

    try {
      const validated = await validateUploadedFile({
        tempFilePath: file.tempFilePath,
        originalFilename: file.originalFilename,
        declaredMimeType: file.declaredMimeType,
        sizeBytes: file.sizeBytes,
        requestedKind: fields.kind,
        sizeLimits: this.sizeLimits,
      });

      if (fields.projectId) {
        const proj = await this.db
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.id, fields.projectId))
          .limit(1);
        if (proj.length === 0) {
          throw new AppError(404, "PROJECT_NOT_FOUND", "Referenced project does not exist.");
        }
      }

      const storageKey = this.storage.generateStorageKey(
        validated.resolvedKind,
        validated.detected.canonicalExt,
      );

      await this.storage.promoteTempFile(file.tempFilePath, storageKey);
      promotedStorageKey = storageKey;

      const now = new Date();
      const [inserted] = await this.db
        .insert(mediaAssets)
        .values({
          projectId: fields.projectId ?? null,
          kind: validated.resolvedKind,
          storageKey,
          originalFilename: validated.safeOriginalFilename,
          mimeType: validated.detected.mimeType,
          sizeBytes: validated.sizeBytes,
          altText: fields.altText ?? "",
          caption: fields.caption ?? "",
          sortOrder: fields.sortOrder ?? 0,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!inserted) {
        throw new Error("Failed to insert media asset metadata.");
      }

      const refs = await this.getProfileMediaRefs();
      return this.toAdminDto(inserted, refs);
    } catch (error) {
      // Ensure neither temp upload nor newly promoted file is leaked on validation or DB failure.
      await this.storage.safeUnlink(file.tempFilePath).catch(() => {});
      if (promotedStorageKey) {
        await this.storage.deleteFile(promotedStorageKey).catch(() => {});
      }
      throw error;
    }
  }

  /**
   * Validates and stores a PDF CV, creates its `media_assets` row (`kind = 'cv'`),
   * and atomically updates `site_profile.active_cv_media_id`. Older CV assets remain
   * preserved in `media_assets` unless explicitly deleted.
   */
  public async uploadAndAssignCv(file: UploadedTempFileInput): Promise<AdminMediaAssetDto> {
    let promotedStorageKey: string | null = null;

    try {
      const validated = await validateUploadedFile({
        tempFilePath: file.tempFilePath,
        originalFilename: file.originalFilename,
        declaredMimeType: file.declaredMimeType,
        sizeBytes: file.sizeBytes,
        requestedKind: "cv",
        sizeLimits: this.sizeLimits,
      });

      const refsBefore = await this.getProfileMediaRefs();
      if (!refsBefore.initialized || !refsBefore.profileId) {
        throw new AppError(
          404,
          "PROFILE_NOT_INITIALIZED",
          "Site profile must be initialized before assigning an active CV.",
        );
      }

      const storageKey = this.storage.generateStorageKey("cv", validated.detected.canonicalExt);
      await this.storage.promoteTempFile(file.tempFilePath, storageKey);
      promotedStorageKey = storageKey;

      const created = await this.db.transaction(async (tx) => {
        const now = new Date();
        const [asset] = await tx
          .insert(mediaAssets)
          .values({
            projectId: null,
            kind: "cv",
            storageKey,
            originalFilename: validated.safeOriginalFilename,
            mimeType: validated.detected.mimeType,
            sizeBytes: validated.sizeBytes,
            altText: "Developer Resume / CV",
            caption: "",
            sortOrder: 0,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        if (!asset) {
          throw new Error("Failed to insert CV media asset metadata.");
        }

        const updatedProfile = await tx
          .update(siteProfile)
          .set({ activeCvMediaId: asset.id, updatedAt: now })
          .where(eq(siteProfile.singletonKey, "default"))
          .returning({ id: siteProfile.id });

        if (updatedProfile.length === 0) {
          throw new AppError(
            404,
            "PROFILE_NOT_INITIALIZED",
            "Site profile must be initialized before assigning an active CV.",
          );
        }

        return asset;
      });

      const refsAfter = await this.getProfileMediaRefs();
      return this.toAdminDto(created, refsAfter);
    } catch (error) {
      await this.storage.safeUnlink(file.tempFilePath).catch(() => {});
      if (promotedStorageKey) {
        await this.storage.deleteFile(promotedStorageKey).catch(() => {});
      }
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // Owner Media Listing, Metadata Update & Protected Deletion
  // ---------------------------------------------------------------------------

  public async listAdminMedia(query: AdminMediaListQuery = {}): Promise<AdminMediaAssetDto[]> {
    const conditions = [];
    if (query.kind) {
      conditions.push(eq(mediaAssets.kind, query.kind));
    }
    if (query.projectId) {
      conditions.push(eq(mediaAssets.projectId, query.projectId));
    }

    const base = this.db.select().from(mediaAssets);
    const rows =
      conditions.length > 0
        ? await base
            .where(and(...conditions))
            .orderBy(asc(mediaAssets.sortOrder), desc(mediaAssets.createdAt))
        : await base.orderBy(asc(mediaAssets.sortOrder), desc(mediaAssets.createdAt));

    const refs = await this.getProfileMediaRefs();
    return rows.map((row) => this.toAdminDto(row, refs));
  }

  public async getAdminMediaById(id: string): Promise<AdminMediaAssetDto> {
    const rows = await this.db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1);
    const row = rows[0];
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Media asset not found.");
    }

    const refs = await this.getProfileMediaRefs();
    return this.toAdminDto(row, refs);
  }

  public async updateMediaMetadata(
    id: string,
    input: UpdateMediaMetadataInput,
  ): Promise<AdminMediaAssetDto> {
    const existingRows = await this.db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Media asset not found.");
    }

    if (input.projectId !== undefined && input.projectId !== null) {
      if (existing.kind === "cv") {
        throw new AppError(
          400,
          "INVALID_MEDIA_KIND",
          "CV media assets cannot be associated with a project.",
        );
      }
      const proj = await this.db
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, input.projectId))
        .limit(1);
      if (proj.length === 0) {
        throw new AppError(404, "PROJECT_NOT_FOUND", "Referenced project does not exist.");
      }
    }

    const updateSet: Partial<typeof mediaAssets.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.altText !== undefined) updateSet.altText = input.altText;
    if (input.caption !== undefined) updateSet.caption = input.caption;
    if (input.sortOrder !== undefined) updateSet.sortOrder = input.sortOrder;
    if (input.projectId !== undefined) updateSet.projectId = input.projectId;

    const [updated] = await this.db
      .update(mediaAssets)
      .set(updateSet)
      .where(eq(mediaAssets.id, id))
      .returning();

    if (!updated) {
      throw new AppError(404, "NOT_FOUND", "Media asset not found.");
    }

    const refs = await this.getProfileMediaRefs();
    return this.toAdminDto(updated, refs);
  }

  /**
   * Deletes a media asset's metadata and physical file while protecting active
   * CV and OG image references from accidental deletion.
   */
  public async deleteMedia(id: string): Promise<{ id: string }> {
    const deleted = await this.db.transaction(async (tx) => {
      const profileRows = await tx
        .select({
          activeCvMediaId: siteProfile.activeCvMediaId,
          ogImageMediaId: siteProfile.ogImageMediaId,
        })
        .from(siteProfile)
        .where(eq(siteProfile.singletonKey, "default"))
        .limit(1);

      const profile = profileRows[0];
      if (profile && (profile.activeCvMediaId === id || profile.ogImageMediaId === id)) {
        throw new AppError(
          409,
          "MEDIA_IN_USE",
          "Cannot delete a media asset currently assigned as the active CV or Open Graph image.",
        );
      }

      const [row] = await tx
        .delete(mediaAssets)
        .where(eq(mediaAssets.id, id))
        .returning({ id: mediaAssets.id, storageKey: mediaAssets.storageKey });

      if (!row) {
        throw new AppError(404, "NOT_FOUND", "Media asset not found.");
      }

      return row;
    });

    // Safely unlink file after transaction commits (handles missing file gracefully).
    await this.storage.deleteFile(deleted.storageKey);

    return { id: deleted.id };
  }

  // ---------------------------------------------------------------------------
  // Public / Owner Media Delivery Resolution
  // ---------------------------------------------------------------------------

  public async resolveDeliveryTarget(
    mediaId: string,
    isAuthenticatedOwner: boolean,
  ): Promise<MediaDeliveryTarget> {
    const rows = await this.db
      .select({
        id: mediaAssets.id,
        kind: mediaAssets.kind,
        storageKey: mediaAssets.storageKey,
        originalFilename: mediaAssets.originalFilename,
        mimeType: mediaAssets.mimeType,
        projectId: mediaAssets.projectId,
        projectStatus: projects.status,
      })
      .from(mediaAssets)
      .leftJoin(projects, eq(mediaAssets.projectId, projects.id))
      .where(eq(mediaAssets.id, mediaId))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Media asset not found.");
    }

    const refs = await this.getProfileMediaRefs();
    const isPublishedProjectMedia = row.projectId !== null && row.projectStatus === "published";
    const isActiveProfileMedia = refs.activeCvMediaId === row.id || refs.ogImageMediaId === row.id;

    const isPubliclyAccessible = isPublishedProjectMedia || isActiveProfileMedia;

    if (!isPubliclyAccessible && !isAuthenticatedOwner) {
      // Consistent 404 prevents disclosing the existence of draft or unassigned media.
      throw new AppError(404, "NOT_FOUND", "Media asset not found.");
    }

    const resolvedFile = await this.storage.resolveAndStat(row.storageKey);
    if (!resolvedFile) {
      throw new AppError(404, "NOT_FOUND", "Media asset not found.");
    }

    return {
      id: row.id,
      kind: row.kind,
      mimeType: row.mimeType,
      originalFilename: row.originalFilename,
      isPubliclyAccessible,
      file: resolvedFile,
    };
  }
}

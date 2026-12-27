import { and, eq, sql } from "drizzle-orm";
import type { AppDatabase } from "../../db/client.js";
import {
  educationEntries,
  primaryCv,
  projectAssets,
  projectPresentations,
  projects,
  supportingDocuments,
  type PrimaryCv,
  type ProjectAsset,
  type ProjectAssetKind,
  type ProjectPresentation,
  type SupportingDocument,
} from "../../db/schema.js";
import { generateStorageKey, type PrivateMediaStorage } from "./storage.js";
import {
  getMaxBytesForCategory,
  MediaError,
  type AllowedMediaMime,
  type MediaContentCategory,
  type MediaLimitsConfig,
} from "./types.js";
import { inspectAndSanitizeStagedFile } from "./validation.js";

/** Fixed PostgreSQL advisory lock serializing concurrent aggregate media quota accounting & cascading parent deletes. */
export const MEDIA_QUOTA_ADVISORY_LOCK_KEY = 783_412_902;

type QueryExecutor = Pick<AppDatabase, "select" | "execute">;

async function calculateTotalStoredMediaBytes(executor: QueryExecutor): Promise<number> {
  const result = await executor.execute(sql`
    SELECT (
      COALESCE((SELECT SUM(size_bytes) FROM project_assets), 0) +
      COALESCE((SELECT SUM(size_bytes) FROM project_presentations), 0) +
      COALESCE((SELECT SUM(size_bytes) FROM supporting_documents), 0) +
      COALESCE((SELECT SUM(size_bytes) FROM primary_cv), 0)
    )::bigint AS total_bytes
  `);

  const rows = (result as unknown as { rows?: Array<{ total_bytes?: string | number }> }).rows ?? [];
  const raw = rows[0]?.total_bytes ?? 0;
  return Number(raw);
}

/**
 * Strips private `storageKey` from API responses returned to callers so internal filesystem
 * layout is never disclosed externally.
 */
export function toPublicAssetMetadata(row: ProjectAsset) {
  return {
    id: row.id,
    projectId: row.projectId,
    kind: row.kind,
    title: row.title,
    altText: row.altText,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    durationSeconds: row.durationSeconds,
    isCover: row.isCover,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toPublicPresentationMetadata(row: ProjectPresentation) {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    allowDownload: row.allowDownload,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toPublicSupportingDocumentMetadata(row: SupportingDocument) {
  return {
    id: row.id,
    educationEntryId: row.educationEntryId,
    title: row.title,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toPublicPrimaryCvMetadata(row: PrimaryCv) {
  return {
    title: row.title,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedAt: row.uploadedAt,
    updatedAt: row.updatedAt,
  };
}

export interface StagedUploadRef {
  tempFilePath: string;
  rawOriginalFilename: string | undefined;
  declaredClientMime: string | undefined;
}

export async function uploadProjectAsset(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  limits: MediaLimitsConfig,
  input: {
    projectId: string;
    kind: ProjectAssetKind;
    title?: string | undefined;
    altText?: string | undefined;
    isCover?: boolean | undefined;
    sortOrder?: number | undefined;
    durationSeconds?: number | undefined;
    file: StagedUploadRef;
  }
): Promise<ProjectAsset> {
  const category: MediaContentCategory = input.kind;
  const maxForCategory = getMaxBytesForCategory(category, limits);

  const validated = await inspectAndSanitizeStagedFile({
    tempFilePath: input.file.tempFilePath,
    expectedCategory: category,
    maxBytes: maxForCategory,
    rawOriginalFilename: input.file.rawOriginalFilename,
    declaredClientMime: input.file.declaredClientMime,
  });

  const storageKey = generateStorageKey("project-assets", validated.canonicalExt);
  let committedToFinalDisk = false;

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${MEDIA_QUOTA_ADVISORY_LOCK_KEY})`);

      const [parentProject] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, input.projectId))
        .limit(1);
      if (!parentProject) {
        throw new MediaError(404, "PARENT_NOT_FOUND", "Target project not found");
      }

      const currentTotal = await calculateTotalStoredMediaBytes(tx);
      if (currentTotal + validated.finalSizeBytes > limits.maxTotalBytes) {
        throw new MediaError(
          413,
          "STORAGE_QUOTA_EXCEEDED",
          "Aggregate media storage quota exceeded"
        );
      }

      if (input.isCover) {
        await tx
          .update(projectAssets)
          .set({ isCover: false, updatedAt: new Date() })
          .where(and(eq(projectAssets.projectId, input.projectId), eq(projectAssets.isCover, true)));
      }

      const [inserted] = await tx
        .insert(projectAssets)
        .values({
          projectId: input.projectId,
          kind: input.kind,
          title: input.title ?? null,
          altText: input.altText ?? "",
          storageKey,
          originalFilename: validated.sanitizedOriginalFilename,
          mimeType: validated.canonicalMime,
          sizeBytes: validated.finalSizeBytes,
          width: validated.width,
          height: validated.height,
          durationSeconds: input.kind === "video" ? (input.durationSeconds ?? null) : null,
          isCover: Boolean(input.isCover),
          sortOrder: input.sortOrder ?? 0,
        })
        .returning();

      if (!inserted) {
        throw new Error("Failed to persist project asset metadata");
      }

      // Promote staged file only after DB constraints succeed; if promotion fails, tx rolls back.
      await storage.commitTempFile(input.file.tempFilePath, storageKey);
      committedToFinalDisk = true;

      return inserted;
    });
  } catch (error) {
    if (committedToFinalDisk) {
      await storage.deleteStoredFile(storageKey).catch(() => undefined);
    }
    throw error;
  }
}

export async function uploadProjectPresentation(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  limits: MediaLimitsConfig,
  input: {
    projectId: string;
    title: string;
    allowDownload?: boolean | undefined;
    sortOrder?: number | undefined;
    file: StagedUploadRef;
  }
): Promise<ProjectPresentation> {
  const maxPdf = getMaxBytesForCategory("pdf", limits);

  const validated = await inspectAndSanitizeStagedFile({
    tempFilePath: input.file.tempFilePath,
    expectedCategory: "pdf",
    maxBytes: maxPdf,
    rawOriginalFilename: input.file.rawOriginalFilename,
    declaredClientMime: input.file.declaredClientMime,
  });

  const storageKey = generateStorageKey("project-presentations", validated.canonicalExt);
  let committedToFinalDisk = false;

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${MEDIA_QUOTA_ADVISORY_LOCK_KEY})`);

      const [parentProject] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, input.projectId))
        .limit(1);
      if (!parentProject) {
        throw new MediaError(404, "PARENT_NOT_FOUND", "Target project not found");
      }

      const currentTotal = await calculateTotalStoredMediaBytes(tx);
      if (currentTotal + validated.finalSizeBytes > limits.maxTotalBytes) {
        throw new MediaError(
          413,
          "STORAGE_QUOTA_EXCEEDED",
          "Aggregate media storage quota exceeded"
        );
      }

      const [inserted] = await tx
        .insert(projectPresentations)
        .values({
          projectId: input.projectId,
          title: input.title,
          storageKey,
          originalFilename: validated.sanitizedOriginalFilename,
          mimeType: validated.canonicalMime,
          sizeBytes: validated.finalSizeBytes,
          allowDownload: Boolean(input.allowDownload ?? false),
          sortOrder: input.sortOrder ?? 0,
        })
        .returning();

      if (!inserted) {
        throw new Error("Failed to persist project presentation metadata");
      }

      await storage.commitTempFile(input.file.tempFilePath, storageKey);
      committedToFinalDisk = true;

      return inserted;
    });
  } catch (error) {
    if (committedToFinalDisk) {
      await storage.deleteStoredFile(storageKey).catch(() => undefined);
    }
    throw error;
  }
}

export async function uploadSupportingDocument(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  limits: MediaLimitsConfig,
  input: {
    educationEntryId: string;
    title: string;
    sortOrder?: number | undefined;
    file: StagedUploadRef;
  }
): Promise<SupportingDocument> {
  const maxPdf = getMaxBytesForCategory("pdf", limits);

  const validated = await inspectAndSanitizeStagedFile({
    tempFilePath: input.file.tempFilePath,
    expectedCategory: "pdf",
    maxBytes: maxPdf,
    rawOriginalFilename: input.file.rawOriginalFilename,
    declaredClientMime: input.file.declaredClientMime,
  });

  const storageKey = generateStorageKey("supporting-documents", validated.canonicalExt);
  let committedToFinalDisk = false;

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${MEDIA_QUOTA_ADVISORY_LOCK_KEY})`);

      const [parentEntry] = await tx
        .select({ id: educationEntries.id })
        .from(educationEntries)
        .where(eq(educationEntries.id, input.educationEntryId))
        .limit(1);
      if (!parentEntry) {
        throw new MediaError(404, "PARENT_NOT_FOUND", "Target education entry not found");
      }

      const currentTotal = await calculateTotalStoredMediaBytes(tx);
      if (currentTotal + validated.finalSizeBytes > limits.maxTotalBytes) {
        throw new MediaError(
          413,
          "STORAGE_QUOTA_EXCEEDED",
          "Aggregate media storage quota exceeded"
        );
      }

      const [inserted] = await tx
        .insert(supportingDocuments)
        .values({
          educationEntryId: input.educationEntryId,
          title: input.title,
          storageKey,
          originalFilename: validated.sanitizedOriginalFilename,
          mimeType: validated.canonicalMime,
          sizeBytes: validated.finalSizeBytes,
          sortOrder: input.sortOrder ?? 0,
        })
        .returning();

      if (!inserted) {
        throw new Error("Failed to persist supporting document metadata");
      }

      await storage.commitTempFile(input.file.tempFilePath, storageKey);
      committedToFinalDisk = true;

      return inserted;
    });
  } catch (error) {
    if (committedToFinalDisk) {
      await storage.deleteStoredFile(storageKey).catch(() => undefined);
    }
    throw error;
  }
}

export async function upsertPrimaryCv(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  limits: MediaLimitsConfig,
  input: {
    title?: string | undefined;
    file: StagedUploadRef;
  }
): Promise<{ record: PrimaryCv; replacedPreviousFile: boolean }> {
  const maxPdf = getMaxBytesForCategory("pdf", limits);

  const validated = await inspectAndSanitizeStagedFile({
    tempFilePath: input.file.tempFilePath,
    expectedCategory: "pdf",
    maxBytes: maxPdf,
    rawOriginalFilename: input.file.rawOriginalFilename,
    declaredClientMime: input.file.declaredClientMime,
  });

  const storageKey = generateStorageKey("primary-cv", validated.canonicalExt);
  let committedToFinalDisk = false;
  let previousStorageKey: string | null = null;

  try {
    const record = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${MEDIA_QUOTA_ADVISORY_LOCK_KEY})`);

      const [existing] = await tx
        .select()
        .from(primaryCv)
        .where(eq(primaryCv.id, 1))
        .limit(1);

      previousStorageKey = existing?.storageKey ?? null;
      const previousSize = existing?.sizeBytes ?? 0;

      const currentTotal = await calculateTotalStoredMediaBytes(tx);
      if (currentTotal - previousSize + validated.finalSizeBytes > limits.maxTotalBytes) {
        throw new MediaError(
          413,
          "STORAGE_QUOTA_EXCEEDED",
          "Aggregate media storage quota exceeded"
        );
      }

      const now = new Date();
      const [upserted] = await tx
        .insert(primaryCv)
        .values({
          id: 1,
          title: input.title ?? "Curriculum Vitae",
          storageKey,
          originalFilename: validated.sanitizedOriginalFilename,
          mimeType: validated.canonicalMime,
          sizeBytes: validated.finalSizeBytes,
          uploadedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: primaryCv.id,
          set: {
            title: input.title ?? existing?.title ?? "Curriculum Vitae",
            storageKey,
            originalFilename: validated.sanitizedOriginalFilename,
            mimeType: validated.canonicalMime,
            sizeBytes: validated.finalSizeBytes,
            uploadedAt: now,
            updatedAt: now,
          },
        })
        .returning();

      if (!upserted) {
        throw new Error("Failed to persist Primary CV metadata");
      }

      await storage.commitTempFile(input.file.tempFilePath, storageKey);
      committedToFinalDisk = true;

      return upserted;
    });

    // Only unlink the previous Primary CV file AFTER the DB transaction has committed cleanly.
    if (previousStorageKey && previousStorageKey !== storageKey) {
      await storage.deleteStoredFile(previousStorageKey).catch(() => undefined);
    }

    return { record, replacedPreviousFile: Boolean(previousStorageKey) };
  } catch (error) {
    if (committedToFinalDisk) {
      await storage.deleteStoredFile(storageKey).catch(() => undefined);
    }
    throw error;
  }
}

export async function updateProjectPresentationPolicy(
  db: AppDatabase,
  id: string,
  patch: {
    title?: string | undefined;
    allowDownload?: boolean | undefined;
    sortOrder?: number | undefined;
  }
): Promise<ProjectPresentation | null> {
  const updateSet: {
    title?: string;
    allowDownload?: boolean;
    sortOrder?: number;
    updatedAt: Date;
  } = { updatedAt: new Date() };

  if (patch.title !== undefined) updateSet.title = patch.title;
  if (patch.allowDownload !== undefined) updateSet.allowDownload = patch.allowDownload;
  if (patch.sortOrder !== undefined) updateSet.sortOrder = patch.sortOrder;

  const [updated] = await db
    .update(projectPresentations)
    .set(updateSet)
    .where(eq(projectPresentations.id, id))
    .returning();

  return updated ?? null;
}

export async function deleteProjectAsset(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  id: string
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(projectAssets)
      .where(eq(projectAssets.id, id))
      .returning({ storageKey: projectAssets.storageKey });

    if (!deleted) {
      return false;
    }

    await storage.deleteStoredFile(deleted.storageKey);
    return true;
  });
}

export async function deleteProjectPresentation(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  id: string
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(projectPresentations)
      .where(eq(projectPresentations.id, id))
      .returning({ storageKey: projectPresentations.storageKey });

    if (!deleted) {
      return false;
    }

    await storage.deleteStoredFile(deleted.storageKey);
    return true;
  });
}

export async function deleteSupportingDocument(
  db: AppDatabase,
  storage: PrivateMediaStorage,
  id: string
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(supportingDocuments)
      .where(eq(supportingDocuments.id, id))
      .returning({ storageKey: supportingDocuments.storageKey });

    if (!deleted) {
      return false;
    }

    await storage.deleteStoredFile(deleted.storageKey);
    return true;
  });
}

export async function deletePrimaryCv(
  db: AppDatabase,
  storage: PrivateMediaStorage
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(primaryCv)
      .where(eq(primaryCv.id, 1))
      .returning({ storageKey: primaryCv.storageKey });

    if (!deleted) {
      return false;
    }

    await storage.deleteStoredFile(deleted.storageKey);
    return true;
  });
}

export interface ResolvableMediaRecord {
  storageKey: string;
  mimeType: AllowedMediaMime;
  originalFilename: string;
  isVideo: boolean;
  allowDownload: boolean;
}

export async function getPublicProjectAsset(
  db: AppDatabase,
  id: string
): Promise<ResolvableMediaRecord | null> {
  const [row] = await db
    .select({
      storageKey: projectAssets.storageKey,
      mimeType: projectAssets.mimeType,
      originalFilename: projectAssets.originalFilename,
      kind: projectAssets.kind,
    })
    .from(projectAssets)
    .innerJoin(projects, eq(projectAssets.projectId, projects.id))
    .where(and(eq(projectAssets.id, id), eq(projects.publicationStatus, "published")))
    .limit(1);

  if (!row) return null;
  return {
    storageKey: row.storageKey,
    mimeType: row.mimeType as AllowedMediaMime,
    originalFilename: row.originalFilename,
    isVideo: row.kind === "video",
    allowDownload: false,
  };
}

export async function getPublicProjectPresentation(
  db: AppDatabase,
  id: string
): Promise<ResolvableMediaRecord | null> {
  const [row] = await db
    .select({
      storageKey: projectPresentations.storageKey,
      mimeType: projectPresentations.mimeType,
      originalFilename: projectPresentations.originalFilename,
      allowDownload: projectPresentations.allowDownload,
    })
    .from(projectPresentations)
    .innerJoin(projects, eq(projectPresentations.projectId, projects.id))
    .where(and(eq(projectPresentations.id, id), eq(projects.publicationStatus, "published")))
    .limit(1);

  if (!row) return null;
  return {
    storageKey: row.storageKey,
    mimeType: row.mimeType as AllowedMediaMime,
    originalFilename: row.originalFilename,
    isVideo: false,
    allowDownload: row.allowDownload,
  };
}

export async function getPublicSupportingDocument(
  db: AppDatabase,
  id: string
): Promise<ResolvableMediaRecord | null> {
  const [row] = await db
    .select({
      storageKey: supportingDocuments.storageKey,
      mimeType: supportingDocuments.mimeType,
      originalFilename: supportingDocuments.originalFilename,
    })
    .from(supportingDocuments)
    .innerJoin(educationEntries, eq(supportingDocuments.educationEntryId, educationEntries.id))
    .where(
      and(eq(supportingDocuments.id, id), eq(educationEntries.publicationStatus, "published"))
    )
    .limit(1);

  if (!row) return null;
  return {
    storageKey: row.storageKey,
    mimeType: row.mimeType as AllowedMediaMime,
    originalFilename: row.originalFilename,
    isVideo: false,
    allowDownload: false,
  };
}

export async function getPrimaryCvMediaRecord(
  db: AppDatabase
): Promise<ResolvableMediaRecord | null> {
  const [row] = await db
    .select({
      storageKey: primaryCv.storageKey,
      mimeType: primaryCv.mimeType,
      originalFilename: primaryCv.originalFilename,
    })
    .from(primaryCv)
    .where(eq(primaryCv.id, 1))
    .limit(1);

  if (!row) return null;
  return {
    storageKey: row.storageKey,
    mimeType: row.mimeType as AllowedMediaMime,
    originalFilename: row.originalFilename,
    isVideo: false,
    allowDownload: false,
  };
}

export async function getOwnerProjectAsset(
  db: AppDatabase,
  id: string
): Promise<ResolvableMediaRecord | null> {
  const [row] = await db
    .select({
      storageKey: projectAssets.storageKey,
      mimeType: projectAssets.mimeType,
      originalFilename: projectAssets.originalFilename,
      kind: projectAssets.kind,
    })
    .from(projectAssets)
    .where(eq(projectAssets.id, id))
    .limit(1);

  if (!row) return null;
  return {
    storageKey: row.storageKey,
    mimeType: row.mimeType as AllowedMediaMime,
    originalFilename: row.originalFilename,
    isVideo: row.kind === "video",
    allowDownload: false,
  };
}

export async function getOwnerProjectPresentation(
  db: AppDatabase,
  id: string
): Promise<ResolvableMediaRecord | null> {
  const [row] = await db
    .select({
      storageKey: projectPresentations.storageKey,
      mimeType: projectPresentations.mimeType,
      originalFilename: projectPresentations.originalFilename,
      allowDownload: projectPresentations.allowDownload,
    })
    .from(projectPresentations)
    .where(eq(projectPresentations.id, id))
    .limit(1);

  if (!row) return null;
  return {
    storageKey: row.storageKey,
    mimeType: row.mimeType as AllowedMediaMime,
    originalFilename: row.originalFilename,
    isVideo: false,
    allowDownload: row.allowDownload,
  };
}

export async function getOwnerSupportingDocument(
  db: AppDatabase,
  id: string
): Promise<ResolvableMediaRecord | null> {
  const [row] = await db
    .select({
      storageKey: supportingDocuments.storageKey,
      mimeType: supportingDocuments.mimeType,
      originalFilename: supportingDocuments.originalFilename,
    })
    .from(supportingDocuments)
    .where(eq(supportingDocuments.id, id))
    .limit(1);

  if (!row) return null;
  return {
    storageKey: row.storageKey,
    mimeType: row.mimeType as AllowedMediaMime,
    originalFilename: row.originalFilename,
    isVideo: false,
    allowDownload: false,
  };
}

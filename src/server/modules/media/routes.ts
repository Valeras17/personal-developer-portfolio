import fastifyMultipart from "@fastify/multipart";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { createRequireAuth, requirePermission, type JwtConfig } from "../auth/index.js";
import {
  deletePrimaryCv,
  deleteProjectAsset,
  deleteProjectPresentation,
  deleteSupportingDocument,
  getOwnerProjectAsset,
  getOwnerProjectPresentation,
  getOwnerSupportingDocument,
  getPrimaryCvMediaRecord,
  getPublicProjectAsset,
  getPublicProjectPresentation,
  getPublicSupportingDocument,
  toPublicAssetMetadata,
  toPublicPresentationMetadata,
  toPublicPrimaryCvMetadata,
  toPublicSupportingDocumentMetadata,
  updateProjectPresentationPolicy,
  uploadProjectAsset,
  uploadProjectPresentation,
  uploadSupportingDocument,
  upsertPrimaryCv,
} from "./service.js";
import { PrivateMediaStorage, streamMediaFileResponse } from "./storage.js";
import {
  getHardMaxUploadBytes,
  MediaError,
  type MediaLimitsConfig,
} from "./types.js";

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

const booleanFieldSchema = z
  .union([z.boolean(), z.string()])
  .transform((value, ctx) => {
    if (typeof value === "boolean") return value;
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0" || normalized === "") return false;
    ctx.addIssue({ code: "custom", message: "Expected boolean field" });
    return z.NEVER;
  });

const optionalIntFieldSchema = z
  .union([z.number(), z.string()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined || value === "") return undefined;
    const num = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(num)) {
      ctx.addIssue({ code: "custom", message: "Expected integer field" });
      return z.NEVER;
    }
    return num;
  });

const uploadAssetFieldsSchema = z.object({
  projectId: z.string().uuid(),
  kind: z.enum(["image", "video"]),
  title: z.string().trim().min(1).max(200).optional(),
  altText: z.string().trim().max(300).optional(),
  isCover: booleanFieldSchema.optional(),
  sortOrder: optionalIntFieldSchema,
  durationSeconds: optionalIntFieldSchema.refine(
    (v) => v === undefined || v > 0,
    "durationSeconds must be positive"
  ),
});

const uploadPresentationFieldsSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  allowDownload: booleanFieldSchema.optional(),
  sortOrder: optionalIntFieldSchema,
});

const patchPresentationBodySchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    allowDownload: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  })
  .strict()
  .refine(
    (v) => v.title !== undefined || v.allowDownload !== undefined || v.sortOrder !== undefined,
    "At least one field must be provided"
  );

const uploadSupportingDocFieldsSchema = z.object({
  educationEntryId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  sortOrder: optionalIntFieldSchema,
});

const upsertPrimaryCvFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

export interface MediaRoutesOptions {
  limits: MediaLimitsConfig;
  jwtConfig: JwtConfig;
  storage?: PrivateMediaStorage | undefined;
}

interface ParsedMultipartUpload {
  fields: Record<string, string>;
  tempFilePath: string;
  rawOriginalFilename: string | undefined;
  declaredClientMime: string | undefined;
}

/**
 * Streams a single-file `multipart/form-data` request to an isolated temporary file
 * while collecting text fields and guaranteeing partial-file cleanup on any failure.
 */
async function receiveSingleMultipartUpload(
  request: FastifyRequest,
  storage: PrivateMediaStorage,
  maxBytes: number
): Promise<ParsedMultipartUpload> {
  if (!request.isMultipart()) {
    throw new MediaError(400, "EXPECTED_MULTIPART", "Request must use multipart/form-data");
  }

  const fields: Record<string, string> = {};
  let stagedTempPath: string | null = null;
  let rawOriginalFilename: string | undefined;
  let declaredClientMime: string | undefined;

  try {
    for await (const part of request.parts()) {
      if (part.type === "file") {
        if (stagedTempPath !== null) {
          // Drain extra stream cleanly before rejecting.
          part.file.resume();
          throw new MediaError(400, "MULTIPLE_FILES_NOT_ALLOWED", "Only one file per upload is allowed");
        }
        rawOriginalFilename = part.filename;
        declaredClientMime = part.mimetype;
        const staged = await storage.stageStreamToTempFile(part.file, maxBytes);
        stagedTempPath = staged.tempFilePath;
      } else {
        if (typeof part.value === "string") {
          fields[part.fieldname] = part.value;
        }
      }
    }

    if (!stagedTempPath) {
      throw new MediaError(400, "MISSING_FILE", "A file upload field is required");
    }

    return {
      fields,
      tempFilePath: stagedTempPath,
      rawOriginalFilename,
      declaredClientMime,
    };
  } catch (error) {
    if (stagedTempPath) {
      await storage.safeUnlinkPath(stagedTempPath);
    }
    throw error;
  }
}

function parseUuidId(params: unknown): string {
  const parsed = uuidParamSchema.safeParse(params);
  if (!parsed.success) {
    throw new MediaError(400, "INVALID_MEDIA_ID", "Invalid media identifier");
  }
  return parsed.data.id;
}

/**
 * Modular Fastify plugin mounting:
 * - Public view-only & Range streaming routes under `/api/media/*` (strictly enforcing
 *   parent `Publication Status` and per-presentation `allowDownload` per ADR 0002).
 * - Private `OWNER`-only upload, management, delete, and draft preview routes under `/api/admin/media/*`.
 */
export const mediaRoutes: FastifyPluginAsync<MediaRoutesOptions> = async (app, options) => {
  const { limits, jwtConfig } = options;
  const storage = options.storage ?? new PrivateMediaStorage(limits);
  await storage.ensureDirectories();

  const hardMaxBytes = getHardMaxUploadBytes(limits);

  await app.register(fastifyMultipart, {
    limits: {
      fieldNameSize: 100,
      fieldSize: 4096,
      fields: 15,
      fileSize: hardMaxBytes,
      files: 1,
      parts: 20,
      headerPairs: 200,
    },
  });

  const requireAuth = createRequireAuth(jwtConfig);
  const requireMediaRead = [requireAuth, requirePermission("media:read")];
  const requireMediaWrite = [requireAuth, requirePermission("media:write")];
  const requireMediaDelete = [requireAuth, requirePermission("media:delete")];
  const requireCvWrite = [requireAuth, requirePermission("cv:write")];

  // =========================================================================
  // PUBLIC VIEWING & STREAMING ROUTES (`/api/media/*`)
  // =========================================================================

  app.get("/media/project-assets/:id", async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    const id = parseUuidId(request.params);
    const asset = await getPublicProjectAsset(app.db, id);
    if (!asset) {
      return reply.code(404).send({ error: "Media resource not found" });
    }

    await streamMediaFileResponse({
      request,
      reply,
      storage,
      storageKey: asset.storageKey,
      mimeType: asset.mimeType,
      originalFilename: asset.originalFilename,
      disposition: "inline",
      supportRange: asset.isVideo,
      cacheControl: "private, no-cache",
    });
  });

  app.get("/media/project-presentations/:id", async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    const id = parseUuidId(request.params);
    const presentation = await getPublicProjectPresentation(app.db, id);
    if (!presentation) {
      return reply.code(404).send({ error: "Media resource not found" });
    }

    await streamMediaFileResponse({
      request,
      reply,
      storage,
      storageKey: presentation.storageKey,
      mimeType: presentation.mimeType,
      originalFilename: presentation.originalFilename,
      disposition: "inline",
      supportRange: false,
      cacheControl: "private, no-cache",
    });
  });

  app.get("/media/project-presentations/:id/download", async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    const id = parseUuidId(request.params);
    const presentation = await getPublicProjectPresentation(app.db, id);
    if (!presentation) {
      return reply.code(404).send({ error: "Media resource not found" });
    }

    // Server-enforced ADR 0002 / Q16 policy: original PDF download permitted ONLY when allowDownload=true.
    if (!presentation.allowDownload) {
      return reply.code(403).send({ error: "Download is disabled for this presentation" });
    }

    await streamMediaFileResponse({
      request,
      reply,
      storage,
      storageKey: presentation.storageKey,
      mimeType: presentation.mimeType,
      originalFilename: presentation.originalFilename,
      disposition: "attachment",
      supportRange: false,
      cacheControl: "private, no-store",
    });
  });

  app.get("/media/supporting-documents/:id", async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    const id = parseUuidId(request.params);
    const doc = await getPublicSupportingDocument(app.db, id);
    if (!doc) {
      return reply.code(404).send({ error: "Media resource not found" });
    }

    await streamMediaFileResponse({
      request,
      reply,
      storage,
      storageKey: doc.storageKey,
      mimeType: doc.mimeType,
      originalFilename: doc.originalFilename,
      disposition: "inline",
      supportRange: false,
      cacheControl: "private, no-cache",
    });
  });

  app.get("/media/primary-cv", async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    const cv = await getPrimaryCvMediaRecord(app.db);
    if (!cv) {
      return reply.code(404).send({ error: "Primary CV not uploaded" });
    }

    // Original CV PDF is view-only inline and excluded from search engine indexing (Q8, ADR 0002).
    await streamMediaFileResponse({
      request,
      reply,
      storage,
      storageKey: cv.storageKey,
      mimeType: cv.mimeType,
      originalFilename: cv.originalFilename,
      disposition: "inline",
      supportRange: false,
      cacheControl: "private, no-cache",
      noindex: true,
    });
  });

  // =========================================================================
  // PRIVATE ADMIN MEDIA UPLOAD, MANAGEMENT & DRAFT PREVIEW (`/api/admin/media/*`)
  // =========================================================================

  app.post("/admin/media/project-assets", { preHandler: requireMediaWrite }, async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    reply.header("Cache-Control", "private, no-store");
    reply.header("X-Robots-Tag", "noindex, nofollow");

    const releaseSlot = storage.acquireUploadSlot();
    let tempFilePath: string | null = null;
    try {
      const maxAssetStream = Math.max(limits.maxImageBytes, limits.maxVideoBytes);
      const uploaded = await receiveSingleMultipartUpload(request, storage, maxAssetStream);
      tempFilePath = uploaded.tempFilePath;

      const parsedFields = uploadAssetFieldsSchema.safeParse(uploaded.fields);
      if (!parsedFields.success) {
        throw new MediaError(400, "INVALID_MEDIA_FIELDS", "Invalid project asset upload metadata");
      }

      const created = await uploadProjectAsset(app.db, storage, limits, {
        ...parsedFields.data,
        file: {
          tempFilePath: uploaded.tempFilePath,
          rawOriginalFilename: uploaded.rawOriginalFilename,
          declaredClientMime: uploaded.declaredClientMime,
        },
      });
      tempFilePath = null; // Moved to final location on commit.

      return reply.code(201).send({ asset: toPublicAssetMetadata(created) });
    } finally {
      if (tempFilePath) {
        await storage.safeUnlinkPath(tempFilePath);
      }
      releaseSlot();
    }
  });

  app.delete("/admin/media/project-assets/:id", { preHandler: requireMediaDelete }, async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    reply.header("Cache-Control", "private, no-store");
    reply.header("X-Robots-Tag", "noindex, nofollow");

    const id = parseUuidId(request.params);
    const deleted = await deleteProjectAsset(app.db, storage, id);
    if (!deleted) {
      return reply.code(404).send({ error: "Project asset not found" });
    }
    return reply.code(200).send({ status: "deleted" });
  });

  app.get("/admin/media/project-assets/:id", { preHandler: requireMediaRead }, async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    const id = parseUuidId(request.params);
    const asset = await getOwnerProjectAsset(app.db, id);
    if (!asset) {
      return reply.code(404).send({ error: "Media resource not found" });
    }

    await streamMediaFileResponse({
      request,
      reply,
      storage,
      storageKey: asset.storageKey,
      mimeType: asset.mimeType,
      originalFilename: asset.originalFilename,
      disposition: "inline",
      supportRange: asset.isVideo,
      cacheControl: "private, no-store",
      noindex: true,
    });
  });

  app.post(
    "/admin/media/project-presentations",
    { preHandler: requireMediaWrite },
    async (request, reply) => {
      if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
      reply.header("Cache-Control", "private, no-store");
      reply.header("X-Robots-Tag", "noindex, nofollow");

      const releaseSlot = storage.acquireUploadSlot();
      let tempFilePath: string | null = null;
      try {
        const uploaded = await receiveSingleMultipartUpload(request, storage, limits.maxPdfBytes);
        tempFilePath = uploaded.tempFilePath;

        const parsedFields = uploadPresentationFieldsSchema.safeParse(uploaded.fields);
        if (!parsedFields.success) {
          throw new MediaError(
            400,
            "INVALID_MEDIA_FIELDS",
            "Invalid project presentation upload metadata"
          );
        }

        const created = await uploadProjectPresentation(app.db, storage, limits, {
          ...parsedFields.data,
          file: {
            tempFilePath: uploaded.tempFilePath,
            rawOriginalFilename: uploaded.rawOriginalFilename,
            declaredClientMime: uploaded.declaredClientMime,
          },
        });
        tempFilePath = null;

        return reply.code(201).send({ presentation: toPublicPresentationMetadata(created) });
      } finally {
        if (tempFilePath) {
          await storage.safeUnlinkPath(tempFilePath);
        }
        releaseSlot();
      }
    }
  );

  app.patch(
    "/admin/media/project-presentations/:id",
    { preHandler: requireMediaWrite },
    async (request, reply) => {
      if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
      reply.header("Cache-Control", "private, no-store");
      reply.header("X-Robots-Tag", "noindex, nofollow");

      const id = parseUuidId(request.params);
      const parsedBody = patchPresentationBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.code(400).send({ error: "Invalid presentation update payload" });
      }

      const updated = await updateProjectPresentationPolicy(app.db, id, parsedBody.data);
      if (!updated) {
        return reply.code(404).send({ error: "Project presentation not found" });
      }
      return reply.code(200).send({ presentation: toPublicPresentationMetadata(updated) });
    }
  );

  app.delete(
    "/admin/media/project-presentations/:id",
    { preHandler: requireMediaDelete },
    async (request, reply) => {
      if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
      reply.header("Cache-Control", "private, no-store");
      reply.header("X-Robots-Tag", "noindex, nofollow");

      const id = parseUuidId(request.params);
      const deleted = await deleteProjectPresentation(app.db, storage, id);
      if (!deleted) {
        return reply.code(404).send({ error: "Project presentation not found" });
      }
      return reply.code(200).send({ status: "deleted" });
    }
  );

  app.get(
    "/admin/media/project-presentations/:id",
    { preHandler: requireMediaRead },
    async (request, reply) => {
      if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
      const id = parseUuidId(request.params);
      const presentation = await getOwnerProjectPresentation(app.db, id);
      if (!presentation) {
        return reply.code(404).send({ error: "Media resource not found" });
      }

      await streamMediaFileResponse({
        request,
        reply,
        storage,
        storageKey: presentation.storageKey,
        mimeType: presentation.mimeType,
        originalFilename: presentation.originalFilename,
        disposition: "inline",
        supportRange: false,
        cacheControl: "private, no-store",
        noindex: true,
      });
    }
  );

  app.post(
    "/admin/media/supporting-documents",
    { preHandler: requireMediaWrite },
    async (request, reply) => {
      if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
      reply.header("Cache-Control", "private, no-store");
      reply.header("X-Robots-Tag", "noindex, nofollow");

      const releaseSlot = storage.acquireUploadSlot();
      let tempFilePath: string | null = null;
      try {
        const uploaded = await receiveSingleMultipartUpload(request, storage, limits.maxPdfBytes);
        tempFilePath = uploaded.tempFilePath;

        const parsedFields = uploadSupportingDocFieldsSchema.safeParse(uploaded.fields);
        if (!parsedFields.success) {
          throw new MediaError(
            400,
            "INVALID_MEDIA_FIELDS",
            "Invalid supporting document upload metadata"
          );
        }

        const created = await uploadSupportingDocument(app.db, storage, limits, {
          ...parsedFields.data,
          file: {
            tempFilePath: uploaded.tempFilePath,
            rawOriginalFilename: uploaded.rawOriginalFilename,
            declaredClientMime: uploaded.declaredClientMime,
          },
        });
        tempFilePath = null;

        return reply.code(201).send({ document: toPublicSupportingDocumentMetadata(created) });
      } finally {
        if (tempFilePath) {
          await storage.safeUnlinkPath(tempFilePath);
        }
        releaseSlot();
      }
    }
  );

  app.delete(
    "/admin/media/supporting-documents/:id",
    { preHandler: requireMediaDelete },
    async (request, reply) => {
      if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
      reply.header("Cache-Control", "private, no-store");
      reply.header("X-Robots-Tag", "noindex, nofollow");

      const id = parseUuidId(request.params);
      const deleted = await deleteSupportingDocument(app.db, storage, id);
      if (!deleted) {
        return reply.code(404).send({ error: "Supporting document not found" });
      }
      return reply.code(200).send({ status: "deleted" });
    }
  );

  app.get(
    "/admin/media/supporting-documents/:id",
    { preHandler: requireMediaRead },
    async (request, reply) => {
      if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
      const id = parseUuidId(request.params);
      const doc = await getOwnerSupportingDocument(app.db, id);
      if (!doc) {
        return reply.code(404).send({ error: "Media resource not found" });
      }

      await streamMediaFileResponse({
        request,
        reply,
        storage,
        storageKey: doc.storageKey,
        mimeType: doc.mimeType,
        originalFilename: doc.originalFilename,
        disposition: "inline",
        supportRange: false,
        cacheControl: "private, no-store",
        noindex: true,
      });
    }
  );

  app.put("/admin/media/primary-cv", { preHandler: requireCvWrite }, async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    reply.header("Cache-Control", "private, no-store");
    reply.header("X-Robots-Tag", "noindex, nofollow");

    const releaseSlot = storage.acquireUploadSlot();
    let tempFilePath: string | null = null;
    try {
      const uploaded = await receiveSingleMultipartUpload(request, storage, limits.maxPdfBytes);
      tempFilePath = uploaded.tempFilePath;

      const parsedFields = upsertPrimaryCvFieldsSchema.safeParse(uploaded.fields);
      if (!parsedFields.success) {
        throw new MediaError(400, "INVALID_MEDIA_FIELDS", "Invalid Primary CV upload metadata");
      }

      const { record } = await upsertPrimaryCv(app.db, storage, limits, {
        ...parsedFields.data,
        file: {
          tempFilePath: uploaded.tempFilePath,
          rawOriginalFilename: uploaded.rawOriginalFilename,
          declaredClientMime: uploaded.declaredClientMime,
        },
      });
      tempFilePath = null;

      return reply.code(200).send({ primaryCv: toPublicPrimaryCvMetadata(record) });
    } finally {
      if (tempFilePath) {
        await storage.safeUnlinkPath(tempFilePath);
      }
      releaseSlot();
    }
  });

  app.delete("/admin/media/primary-cv", { preHandler: requireMediaDelete }, async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    reply.header("Cache-Control", "private, no-store");
    reply.header("X-Robots-Tag", "noindex, nofollow");

    const deleted = await deletePrimaryCv(app.db, storage);
    if (!deleted) {
      return reply.code(404).send({ error: "Primary CV not uploaded" });
    }
    return reply.code(200).send({ status: "deleted" });
  });

  app.get("/admin/media/primary-cv", { preHandler: requireMediaRead }, async (request, reply) => {
    if (!app.db) throw new MediaError(503, "MEDIA_UNAVAILABLE", "Media service unavailable");
    const cv = await getPrimaryCvMediaRecord(app.db);
    if (!cv) {
      return reply.code(404).send({ error: "Primary CV not uploaded" });
    }

    await streamMediaFileResponse({
      request,
      reply,
      storage,
      storageKey: cv.storageKey,
      mimeType: cv.mimeType,
      originalFilename: cv.originalFilename,
      disposition: "inline",
      supportRange: false,
      cacheControl: "private, no-store",
      noindex: true,
    });
  });
};

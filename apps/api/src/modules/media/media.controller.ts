import type { NextFunction, Request, Response } from "express";
import {
  adminMediaListQuerySchema,
  updateMediaMetadataSchema,
  uploadMediaFieldsSchema,
  uuidParamSchema,
} from "@portfolio/shared";
import { AppError } from "../../middleware/error-handler.js";
import { parseCookieHeader } from "../auth/cookies.js";
import type { SessionService } from "../auth/session.service.js";
import { isIfRangeSatisfied, parseSingleByteRange } from "./http-range.js";
import type { MediaService } from "./media.service.js";
import type { LocalMediaStorageService } from "./storage.service.js";

function buildSafeContentDisposition(filename: string, forceDownload: boolean): string {
  const safeAscii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_") || "file";
  const encodedUtf8 = encodeURIComponent(filename);
  const disposition = forceDownload ? "attachment" : "inline";
  return `${disposition}; filename="${safeAscii}"; filename*=UTF-8''${encodedUtf8}`;
}

export interface MediaControllerDeps {
  mediaService: MediaService;
  storage: LocalMediaStorageService;
  sessionService: SessionService;
  sessionCookieName: string;
}

export function createMediaController(deps: MediaControllerDeps) {
  const { mediaService, storage, sessionService, sessionCookieName } = deps;

  return {
    listAdmin: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = adminMediaListQuerySchema.parse(req.query);
        const media = await mediaService.listAdminMedia(query);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ media });
      } catch (error) {
        next(error);
      }
    },

    getAdminById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const media = await mediaService.getAdminMediaById(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ media });
      } catch (error) {
        next(error);
      }
    },

    upload: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const file = req.file;
      if (!file) {
        next(new AppError(400, "MISSING_FILE", "A file upload in field 'file' is required."));
        return;
      }

      try {
        const fields = uploadMediaFieldsSchema.parse(req.body ?? {});
        const media = await mediaService.uploadMedia(
          {
            tempFilePath: file.path,
            originalFilename: file.originalname,
            declaredMimeType: file.mimetype,
            sizeBytes: file.size,
          },
          fields,
        );
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json({ media });
      } catch (error) {
        await storage.safeUnlink(file.path).catch(() => {});
        next(error);
      }
    },

    uploadCv: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const file = req.file;
      if (!file) {
        next(new AppError(400, "MISSING_FILE", "A PDF file upload in field 'file' is required."));
        return;
      }

      try {
        const media = await mediaService.uploadAndAssignCv({
          tempFilePath: file.path,
          originalFilename: file.originalname,
          declaredMimeType: file.mimetype,
          sizeBytes: file.size,
        });
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json({ media });
      } catch (error) {
        await storage.safeUnlink(file.path).catch(() => {});
        next(error);
      }
    },

    updateMetadata: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const input = updateMediaMetadataSchema.parse(req.body);
        const media = await mediaService.updateMediaMetadata(id, input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ media });
      } catch (error) {
        next(error);
      }
    },

    delete: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const deleted = await mediaService.deleteMedia(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ ok: true, id: deleted.id });
      } catch (error) {
        next(error);
      }
    },

    deliver: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const parsedId = uuidParamSchema.safeParse(req.params);
        if (!parsedId.success) {
          throw new AppError(404, "NOT_FOUND", "Media asset not found.");
        }

        // Optional session check: allows authenticated Owner to preview unpublished media
        // without changing 404 isolation for unauthenticated visitors.
        const cookies = parseCookieHeader(req.headers.cookie);
        const rawToken = cookies[sessionCookieName];
        const validatedSession = rawToken
          ? await sessionService.validateSessionToken(rawToken)
          : null;

        const target = await mediaService.resolveDeliveryTarget(
          parsedId.data.id,
          validatedSession !== null,
        );

        const isHead = req.method.toUpperCase() === "HEAD";
        const forceDownload = req.query.download === "1" || req.query.download === "true";

        res.setHeader("Content-Type", target.mimeType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("ETag", target.file.etag);
        res.setHeader("Last-Modified", new Date(target.file.mtimeMs).toUTCString());
        res.setHeader(
          "Content-Disposition",
          buildSafeContentDisposition(target.originalFilename, forceDownload),
        );
        res.setHeader(
          "Cache-Control",
          target.isPubliclyAccessible ? "public, max-age=2592000, immutable" : "private, no-store",
        );

        if (target.mimeType === "application/pdf" && !forceDownload) {
          // Permit browser-native inline PDF viewers inside same-origin frames (Helmet's
          // default `object-src 'none'` blocks Chromium's built-in PDF viewer in <iframe>).
          res.setHeader(
            "Content-Security-Policy",
            "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; object-src 'self'; style-src 'self' 'unsafe-inline'",
          );
        }

        // HTTP byte-range delivery applies strictly to video media.
        if (target.kind === "video") {
          res.setHeader("Accept-Ranges", "bytes");

          const rangeHeader = req.headers.range;
          const ifRangeHeader = req.headers["if-range"];
          const shouldHonorRange =
            typeof rangeHeader === "string" &&
            isIfRangeSatisfied(
              typeof ifRangeHeader === "string" ? ifRangeHeader : undefined,
              target.file.etag,
              target.file.mtimeMs,
            );

          if (shouldHonorRange) {
            const parsedRange = parseSingleByteRange(rangeHeader, target.file.size);
            if (parsedRange.kind === "unsatisfiable") {
              res.status(416);
              res.setHeader("Content-Range", `bytes */${target.file.size}`);
              res.end();
              return;
            }

            if (parsedRange.kind === "valid") {
              res.status(206);
              res.setHeader(
                "Content-Range",
                `bytes ${parsedRange.start}-${parsedRange.end}/${target.file.size}`,
              );
              res.setHeader("Content-Length", String(parsedRange.contentLength));

              if (isHead) {
                res.end();
                return;
              }

              const stream = storage.createReadStream(target.file.realPath, {
                start: parsedRange.start,
                end: parsedRange.end,
              });
              res.on("close", () => {
                if (!res.writableEnded) {
                  stream.destroy();
                }
              });
              stream.on("error", () => {
                if (!res.headersSent) {
                  next(new AppError(404, "NOT_FOUND", "Media asset not found."));
                } else {
                  res.destroy();
                }
              });
              stream.pipe(res);
              return;
            }
          }
        } else {
          res.setHeader("Accept-Ranges", "none");
        }

        // Full 200 OK streaming response
        res.status(200);
        res.setHeader("Content-Length", String(target.file.size));

        if (isHead) {
          res.end();
          return;
        }

        const stream = storage.createReadStream(target.file.realPath);
        res.on("close", () => {
          if (!res.writableEnded) {
            stream.destroy();
          }
        });
        stream.on("error", () => {
          if (!res.headersSent) {
            next(new AppError(404, "NOT_FOUND", "Media asset not found."));
          } else {
            res.destroy();
          }
        });
        stream.pipe(res);
      } catch (error) {
        next(error);
      }
    },
  };
}

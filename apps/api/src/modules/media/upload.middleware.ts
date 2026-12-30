import crypto from "node:crypto";
import multer from "multer";
import type { LocalMediaStorageService } from "./storage.service.js";

export interface UploadMiddlewareOptions {
  storage: LocalMediaStorageService;
  maxUploadBytes: number;
}

/**
 * Streams incoming multipart file uploads directly to a temporary file inside
 * `MEDIA_STORAGE_DIR/.tmp` using random filenames (never user-supplied names)
 * and enforces busboy-level file size and single-file caps.
 */
export function createSingleFileUploadMiddleware(options: UploadMiddlewareOptions) {
  const diskStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        const tmpDir = options.storage.ensureTempDirSync();
        cb(null, tmpDir);
      } catch (err) {
        cb(err as Error, "");
      }
    },
    filename: (_req, _file, cb) => {
      cb(null, `upload-${crypto.randomUUID()}.tmp`);
    },
  });

  return multer({
    storage: diskStorage,
    limits: {
      fileSize: options.maxUploadBytes,
      files: 1,
      fields: 10,
      fieldSize: 16 * 1024,
    },
  }).single("file");
}

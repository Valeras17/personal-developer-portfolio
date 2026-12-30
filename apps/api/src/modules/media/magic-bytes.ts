import fs from "node:fs/promises";
import path from "node:path";
import type { MediaKind } from "@portfolio/shared";
import { AppError } from "../../middleware/error-handler.js";

export type SupportedMediaMime =
  "image/jpeg" | "image/png" | "image/webp" | "video/mp4" | "video/webm" | "application/pdf";

export type CanonicalExtension = ".jpg" | ".png" | ".webp" | ".mp4" | ".webm" | ".pdf";

export interface DetectedFileType {
  mimeType: SupportedMediaMime;
  canonicalExt: CanonicalExtension;
  category: "image" | "video" | "document";
  allowedExtensions: readonly string[];
}

const MP4_MAJOR_BRANDS = new Set([
  "isom",
  "iso2",
  "iso3",
  "iso4",
  "iso5",
  "iso6",
  "mp41",
  "mp42",
  "avc1",
  "M4V ",
  "dash",
  "f4v ",
  "MSNV",
]);

const MIME_TO_SPEC: Record<SupportedMediaMime, DetectedFileType> = {
  "image/jpeg": {
    mimeType: "image/jpeg",
    canonicalExt: ".jpg",
    category: "image",
    allowedExtensions: [".jpg", ".jpeg"],
  },
  "image/png": {
    mimeType: "image/png",
    canonicalExt: ".png",
    category: "image",
    allowedExtensions: [".png"],
  },
  "image/webp": {
    mimeType: "image/webp",
    canonicalExt: ".webp",
    category: "image",
    allowedExtensions: [".webp"],
  },
  "video/mp4": {
    mimeType: "video/mp4",
    canonicalExt: ".mp4",
    category: "video",
    allowedExtensions: [".mp4", ".m4v"],
  },
  "video/webm": {
    mimeType: "video/webm",
    canonicalExt: ".webm",
    category: "video",
    allowedExtensions: [".webm"],
  },
  "application/pdf": {
    mimeType: "application/pdf",
    canonicalExt: ".pdf",
    category: "document",
    allowedExtensions: [".pdf"],
  },
};

export function detectFileSignatureFromBuffer(buf: Buffer): DetectedFileType | null {
  if (buf.length < 4) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return MIME_TO_SPEC["image/png"];
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return MIME_TO_SPEC["image/jpeg"];
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return MIME_TO_SPEC["image/webp"];
  }

  // PDF: %PDF-
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return MIME_TO_SPEC["application/pdf"];
  }

  // MP4: ISO BMFF `ftyp` at offset 4..7 + known MP4 major brand at 8..11
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const majorBrand = buf.subarray(8, 12).toString("ascii");
    if (MP4_MAJOR_BRANDS.has(majorBrand)) {
      return MIME_TO_SPEC["video/mp4"];
    }
  }

  // WebM: EBML header 1A 45 DF A3 + "webm" DocType marker in header bytes
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    if (buf.includes(Buffer.from("webm", "ascii"))) {
      return MIME_TO_SPEC["video/webm"];
    }
  }

  return null;
}

export async function inspectFileSignature(filePath: string): Promise<DetectedFileType | null> {
  const handle = await fs.open(filePath, "r");
  try {
    const header = Buffer.alloc(64);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead === 0) {
      return null;
    }
    return detectFileSignatureFromBuffer(header.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

/**
 * Validates and normalizes an uploaded original filename for safe metadata storage.
 * Rejects path traversal attempts, path separators, and control characters.
 */
export function validateAndNormalizeFilename(rawFilename: string): string {
  if (typeof rawFilename !== "string" || rawFilename.trim().length === 0) {
    throw new AppError(400, "INVALID_FILENAME", "Uploaded file must have a valid filename.");
  }

  if (
    rawFilename.includes("\0") ||
    rawFilename.includes("/") ||
    rawFilename.includes("\\") ||
    rawFilename.includes("..")
  ) {
    throw new AppError(
      400,
      "INVALID_FILENAME",
      "Filename contains forbidden path traversal or separator characters.",
    );
  }

  // Strip control characters and collapse whitespace for safe display/Content-Disposition metadata.
  const cleaned = rawFilename
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f"]/g, "")
    .trim();

  if (cleaned.length === 0 || cleaned === "." || cleaned === "..") {
    throw new AppError(400, "INVALID_FILENAME", "Uploaded filename is invalid.");
  }

  return cleaned.slice(0, 255);
}

export interface MediaSizeLimitsBytes {
  image: number;
  video: number;
  document: number;
}

export interface ValidatedUploadFile {
  detected: DetectedFileType;
  resolvedKind: MediaKind;
  safeOriginalFilename: string;
  sizeBytes: number;
}

export async function validateUploadedFile(params: {
  tempFilePath: string;
  originalFilename: string;
  declaredMimeType: string;
  sizeBytes: number;
  requestedKind?: MediaKind;
  sizeLimits: MediaSizeLimitsBytes;
}): Promise<ValidatedUploadFile> {
  const safeOriginalFilename = validateAndNormalizeFilename(params.originalFilename);

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    throw new AppError(400, "EMPTY_FILE", "Uploaded file cannot be empty.");
  }

  const detected = await inspectFileSignature(params.tempFilePath);
  if (!detected) {
    throw new AppError(
      400,
      "UNSUPPORTED_FILE_TYPE",
      "File content does not match a supported image, video, or PDF signature.",
    );
  }

  // Validate declared MIME matches detected signature (reject spoofed or mismatched MIME types)
  const declared = params.declaredMimeType.trim().toLowerCase();
  if (declared && declared !== detected.mimeType) {
    throw new AppError(
      400,
      "MIME_MISMATCH",
      `Declared MIME type (${declared}) does not match detected file content (${detected.mimeType}).`,
    );
  }

  // Validate filename extension matches detected file type
  const ext = path.extname(safeOriginalFilename).toLowerCase();
  if (!ext || !detected.allowedExtensions.includes(ext)) {
    throw new AppError(
      400,
      "EXTENSION_MISMATCH",
      `Filename extension (${ext || "none"}) does not match detected file type (${detected.mimeType}).`,
    );
  }

  // Determine & verify requested MediaKind
  let resolvedKind: MediaKind;
  if (params.requestedKind === "cv") {
    if (detected.mimeType !== "application/pdf") {
      throw new AppError(400, "KIND_MISMATCH", "CV uploads must be valid PDF documents.");
    }
    resolvedKind = "cv";
  } else if (params.requestedKind) {
    if (params.requestedKind !== detected.category) {
      throw new AppError(
        400,
        "KIND_MISMATCH",
        `Uploaded file type (${detected.category}) does not match requested media kind (${params.requestedKind}).`,
      );
    }
    resolvedKind = params.requestedKind;
  } else {
    resolvedKind = detected.category;
  }

  // Enforce per-category maximum file size
  const categoryMaxBytes = params.sizeLimits[detected.category];
  if (params.sizeBytes > categoryMaxBytes) {
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      `File exceeds the maximum allowed size for ${detected.category} uploads.`,
    );
  }

  return {
    detected,
    resolvedKind,
    safeOriginalFilename,
    sizeBytes: params.sizeBytes,
  };
}

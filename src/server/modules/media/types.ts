/**
 * Canonical private media buckets matching the 4 database-backed media entities.
 */
export type MediaBucket =
  | "project-assets"
  | "project-presentations"
  | "supporting-documents"
  | "primary-cv";

export type MediaContentCategory = "image" | "video" | "pdf";

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";
export type AllowedVideoMime = "video/mp4" | "video/webm";
export type AllowedPdfMime = "application/pdf";
export type AllowedMediaMime = AllowedImageMime | AllowedVideoMime | AllowedPdfMime;

export interface MediaMimeSpec {
  canonicalMime: AllowedMediaMime;
  canonicalExt: "jpg" | "png" | "webp" | "mp4" | "webm" | "pdf";
  acceptedExtensions: readonly string[];
  acceptedClientMimes: readonly string[];
  category: MediaContentCategory;
}

/**
 * Strict allowlist of permitted binary media types.
 * Explicitly excludes SVG, HTML, JavaScript, XML, archives, and office formats.
 */
export const ALLOWED_MEDIA_SPECS: Readonly<Record<AllowedMediaMime, MediaMimeSpec>> = Object.freeze({
  "image/jpeg": {
    canonicalMime: "image/jpeg",
    canonicalExt: "jpg",
    acceptedExtensions: [".jpg", ".jpeg"],
    acceptedClientMimes: ["image/jpeg", "image/jpg"],
    category: "image",
  },
  "image/png": {
    canonicalMime: "image/png",
    canonicalExt: "png",
    acceptedExtensions: [".png"],
    acceptedClientMimes: ["image/png"],
    category: "image",
  },
  "image/webp": {
    canonicalMime: "image/webp",
    canonicalExt: "webp",
    acceptedExtensions: [".webp"],
    acceptedClientMimes: ["image/webp"],
    category: "image",
  },
  "video/mp4": {
    canonicalMime: "video/mp4",
    canonicalExt: "mp4",
    acceptedExtensions: [".mp4"],
    acceptedClientMimes: ["video/mp4"],
    category: "video",
  },
  "video/webm": {
    canonicalMime: "video/webm",
    canonicalExt: "webm",
    acceptedExtensions: [".webm"],
    acceptedClientMimes: ["video/webm"],
    category: "video",
  },
  "application/pdf": {
    canonicalMime: "application/pdf",
    canonicalExt: "pdf",
    acceptedExtensions: [".pdf"],
    acceptedClientMimes: ["application/pdf"],
    category: "pdf",
  },
});

export interface MediaLimitsConfig {
  storageDir: string;
  maxImageBytes: number;
  maxVideoBytes: number;
  maxPdfBytes: number;
  maxTotalBytes: number;
  maxConcurrentUploads: number;
}

/**
 * Typed domain/security error for media upload, quota, validation, and viewing checks.
 * Never embeds internal filesystem paths in public messages.
 */
export class MediaError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "MediaError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function getMaxBytesForCategory(
  category: MediaContentCategory,
  limits: MediaLimitsConfig
): number {
  switch (category) {
    case "image":
      return limits.maxImageBytes;
    case "video":
      return limits.maxVideoBytes;
    case "pdf":
      return limits.maxPdfBytes;
  }
}

export function getHardMaxUploadBytes(limits: MediaLimitsConfig): number {
  return Math.max(limits.maxImageBytes, limits.maxVideoBytes, limits.maxPdfBytes);
}

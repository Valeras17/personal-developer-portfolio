import fs from "node:fs/promises";
import path from "node:path";
import { fileTypeFromFile } from "file-type";
import { sanitizeImageBuffer } from "./sanitize-image.js";
import {
  ALLOWED_MEDIA_SPECS,
  MediaError,
  type AllowedImageMime,
  type AllowedMediaMime,
  type MediaContentCategory,
  type MediaMimeSpec,
} from "./types.js";

/** Disallowed PDF active-script or external-launch triggers. */
const DANGEROUS_PDF_TOKEN_PATTERN = /\/(?:JavaScript|JS(?=[\s/<(\[])|Launch(?=[\s/<(\[]))/u;

/** Leading HTML/SVG markup markers that must never appear at the start of uploaded media. */
const ACTIVE_MARKUP_PREFIX_PATTERN = /^\s*(?:<!doctype\s+html|<html\b|<svg\b|<script\b|<\?xml\b)/i;

export interface ValidatedUploadContent {
  canonicalMime: AllowedMediaMime;
  canonicalExt: MediaMimeSpec["canonicalExt"];
  sanitizedOriginalFilename: string;
  finalSizeBytes: number;
  width: number | null;
  height: number | null;
  strippedMetadata: boolean;
}

/**
 * Sanitizes a user-supplied filename strictly for database metadata and Content-Disposition.
 * Never used to construct filesystem paths.
 */
export function sanitizeOriginalFilename(
  rawFilename: string | undefined,
  fallbackExt: string
): string {
  const safeExt = fallbackExt.startsWith(".") ? fallbackExt : `.${fallbackExt}`;
  if (!rawFilename || typeof rawFilename !== "string") {
    return `file${safeExt}`;
  }

  // Strip Windows and POSIX directory components and control/null characters.
  const withoutDirs = rawFilename
    .replace(/\0/gu, "")
    .split(/[\\/]/u)
    .pop() ?? "";
  const cleaned = withoutDirs
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/gu, "")
    .replace(/^\.+/u, "")
    .trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return `file${safeExt}`;
  }

  if (cleaned.length <= 255) {
    return cleaned;
  }

  const ext = path.posix.extname(cleaned).slice(0, 16);
  const stem = cleaned.slice(0, Math.max(1, 255 - ext.length));
  return `${stem}${ext}`;
}

function normalizeClientMime(rawMime: string | undefined): string | null {
  if (!rawMime || typeof rawMime !== "string") {
    return null;
  }
  const base = rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
  return base.length > 0 ? base : null;
}

/** Decodes PDF name-token `#XX` hex escapes (PDF 1.7 §7.3.5) to catch obfuscated active tokens. */
function decodePdfNameEscapes(rawLatin1: string): string {
  return rawLatin1.replace(/\/([A-Za-z0-9#]+)/gu, (match, token: string) => {
    if (!token.includes("#")) return match;
    const decoded = token.replace(/#([0-9a-fA-F]{2})/gu, (_hexMatch, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    );
    return `/${decoded}`;
  });
}

/**
 * Validates that a PDF starts at byte 0 with `%PDF-1.` or `%PDF-2.` (blocking HTML/polyglot
 * prefix attacks), ends with a valid `%%EOF` trailer, and contains no active JS/Launch actions.
 */
async function validatePdfFile(filePath: string, sizeBytes: number): Promise<void> {
  if (sizeBytes < 20) {
    throw new MediaError(400, "MALFORMED_PDF", "Uploaded PDF file is truncated or malformed");
  }

  const content = await fs.readFile(filePath);
  const headerAscii = content.subarray(0, Math.min(16, content.length)).toString("latin1");
  if (!/^%PDF-[12]\.\d/u.test(headerAscii)) {
    throw new MediaError(400, "MALFORMED_PDF", "Uploaded PDF must start with a valid %PDF header");
  }

  const tailStart = Math.max(0, content.length - 2048);
  const tailAscii = content.subarray(tailStart).toString("latin1");
  if (!tailAscii.includes("%%EOF")) {
    throw new MediaError(400, "MALFORMED_PDF", "Uploaded PDF is truncated (missing %%EOF trailer)");
  }

  const normalizedNames = decodePdfNameEscapes(content.toString("latin1"));
  if (DANGEROUS_PDF_TOKEN_PATTERN.test(normalizedNames)) {
    throw new MediaError(
      400,
      "UNSAFE_PDF_CONTENT",
      "Uploaded PDF contains prohibited active script or launch actions"
    );
  }
}

/**
 * Checks leading bytes of video containers to reject HTML/SVG polyglots or malformed files.
 */
async function validateVideoHeader(filePath: string, sizeBytes: number): Promise<void> {
  if (sizeBytes < 16) {
    throw new MediaError(400, "MALFORMED_VIDEO", "Uploaded video file is truncated or malformed");
  }

  const fh = await fs.open(filePath, "r");
  try {
    const head = Buffer.alloc(Math.min(512, sizeBytes));
    await fh.read(head, 0, head.length, 0);
    const headText = head.toString("latin1");
    if (ACTIVE_MARKUP_PREFIX_PATTERN.test(headText)) {
      throw new MediaError(415, "UNSUPPORTED_MEDIA_TYPE", "Active markup files are not allowed");
    }
  } finally {
    await fh.close();
  }
}

/**
 * Performs comprehensive multi-layer inspection of a staged temporary file:
 * 1. Non-empty & size checks.
 * 2. Leading-byte active-content check (rejects SVG/HTML/XML/JS immediately).
 * 3. Binary magic-byte inspection via `file-type`.
 * 4. Strict category allowlist check (image / video / pdf).
 * 5. Declared client MIME & filename extension consistency checks (catching spoofing).
 * 6. Deep container validation + lossless EXIF/metadata stripping for raster images.
 */
export async function inspectAndSanitizeStagedFile(input: {
  tempFilePath: string;
  expectedCategory: MediaContentCategory;
  maxBytes?: number | undefined;
  rawOriginalFilename: string | undefined;
  declaredClientMime: string | undefined;
}): Promise<ValidatedUploadContent> {
  const { tempFilePath, expectedCategory, maxBytes, rawOriginalFilename, declaredClientMime } = input;

  const stat = await fs.stat(tempFilePath);
  if (stat.size <= 0) {
    throw new MediaError(400, "EMPTY_FILE", "Uploaded file must not be empty");
  }
  if (maxBytes !== undefined && stat.size > maxBytes) {
    throw new MediaError(
      413,
      "FILE_TOO_LARGE",
      `Uploaded ${expectedCategory} exceeds maximum allowed size (${maxBytes} bytes)`
    );
  }

  // Inspect leading bytes first to immediately reject SVG, HTML, XML, or script payloads.
  const headHandle = await fs.open(tempFilePath, "r");
  try {
    const probe = Buffer.alloc(Math.min(256, stat.size));
    await headHandle.read(probe, 0, probe.length, 0);
    if (ACTIVE_MARKUP_PREFIX_PATTERN.test(probe.toString("utf8"))) {
      throw new MediaError(
        415,
        "UNSUPPORTED_MEDIA_TYPE",
        "SVG, HTML, XML, and active script files are prohibited"
      );
    }
  } finally {
    await headHandle.close();
  }

  // Reject explicitly forbidden client MIME types (e.g. image/svg+xml, text/html).
  const normalizedClientMime = normalizeClientMime(declaredClientMime);
  if (
    normalizedClientMime &&
    (normalizedClientMime.includes("svg") ||
      normalizedClientMime.startsWith("text/") ||
      normalizedClientMime.includes("javascript") ||
      normalizedClientMime.includes("xml"))
  ) {
    throw new MediaError(415, "UNSUPPORTED_MEDIA_TYPE", "Unsupported or prohibited media type");
  }

  // Detect actual file type from binary magic bytes using `file-type`.
  const detected = await fileTypeFromFile(tempFilePath);
  if (!detected || !(detected.mime in ALLOWED_MEDIA_SPECS)) {
    throw new MediaError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "File content does not match an allowed media format"
    );
  }

  const spec = ALLOWED_MEDIA_SPECS[detected.mime as AllowedMediaMime];
  if (spec.category !== expectedCategory) {
    throw new MediaError(
      415,
      "MEDIA_CATEGORY_MISMATCH",
      `Uploaded file content (${spec.canonicalMime}) is not allowed for ${expectedCategory} uploads`
    );
  }

  // Verify declared client MIME matches detected binary content (allowing generic octet-stream).
  if (
    normalizedClientMime &&
    normalizedClientMime !== "application/octet-stream" &&
    !spec.acceptedClientMimes.includes(normalizedClientMime)
  ) {
    throw new MediaError(
      415,
      "MIME_SPOOF_DETECTED",
      "Declared Content-Type does not match actual file signature"
    );
  }

  const sanitizedOriginalFilename = sanitizeOriginalFilename(
    rawOriginalFilename,
    spec.canonicalExt
  );
  const declaredExt = path.posix.extname(sanitizedOriginalFilename).toLowerCase();
  if (declaredExt && !spec.acceptedExtensions.includes(declaredExt)) {
    throw new MediaError(
      415,
      "EXTENSION_MISMATCH",
      "File extension does not match actual file signature"
    );
  }

  let finalSizeBytes = stat.size;
  let width: number | null = null;
  let height: number | null = null;
  let strippedMetadata = false;

  if (spec.category === "image") {
    const rawBuf = await fs.readFile(tempFilePath);
    const cleaned = sanitizeImageBuffer(rawBuf, spec.canonicalMime as AllowedImageMime);
    width = cleaned.width;
    height = cleaned.height;
    strippedMetadata = cleaned.strippedMetadata;
    if (cleaned.strippedMetadata) {
      await fs.writeFile(tempFilePath, cleaned.buffer);
      finalSizeBytes = cleaned.buffer.byteLength;
    }
  } else if (spec.category === "pdf") {
    await validatePdfFile(tempFilePath, stat.size);
  } else if (spec.category === "video") {
    await validateVideoHeader(tempFilePath, stat.size);
  }

  return {
    canonicalMime: spec.canonicalMime,
    canonicalExt: spec.canonicalExt,
    sanitizedOriginalFilename,
    finalSizeBytes,
    width,
    height,
    strippedMetadata,
  };
}

import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { create as createContentDisposition } from "content-disposition";
import type { FastifyReply, FastifyRequest } from "fastify";
import { combineRanges, parse as parseRange } from "range-parser";
import {
  MediaError,
  type AllowedMediaMime,
  type MediaBucket,
  type MediaLimitsConfig,
} from "./types.js";

const STRICT_STORAGE_KEY_REGEX =
  /^(project-assets|project-presentations|supporting-documents|primary-cv)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|webm|pdf)$/u;

const BUCKETS: readonly MediaBucket[] = [
  "project-assets",
  "project-presentations",
  "supporting-documents",
  "primary-cv",
];

/**
 * Validates that a storage key matches our exact server-generated `<bucket>/<uuid>.<ext>` shape,
 * rejecting any path traversal (`..`), slashes, drive letters, or arbitrary filenames.
 */
export function isValidStorageKey(storageKey: string): boolean {
  return STRICT_STORAGE_KEY_REGEX.test(storageKey);
}

/**
 * Generates an opaque, randomized server-owned storage key (`<bucket>/<uuid>.<ext>`).
 */
export function generateStorageKey(bucket: MediaBucket, ext: string): string {
  const cleanExt = ext.replace(/^\./u, "").toLowerCase();
  const key = `${bucket}/${crypto.randomUUID()}.${cleanExt}`;
  if (!isValidStorageKey(key)) {
    throw new MediaError(500, "INVALID_STORAGE_KEY", "Failed to generate valid storage key");
  }
  return key;
}

function isSamePath(a: string, b: string): boolean {
  if (process.platform === "win32") {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

/**
 * Ensures `candidate` is strictly inside `rootDir` (never equal to root and never escaping via `..`).
 */
function isStrictlyInside(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  return rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Manages private local filesystem media storage outside public static/Astro directories.
 * Enforces strict path containment, symlink rejection, streaming byte caps, atomic temp-file
 * promotion with guaranteed partial-file cleanup, and bounded upload concurrency.
 */
export class PrivateMediaStorage {
  private readonly storageRoot: string;
  private readonly tmpDir: string;
  private readonly maxConcurrentUploads: number;
  private activeUploads = 0;

  constructor(limits: Pick<MediaLimitsConfig, "storageDir" | "maxConcurrentUploads">) {
    const resolvedRoot = path.resolve(limits.storageDir);
    const forbiddenRoots = [
      path.resolve(process.cwd(), "src", "web"),
      path.resolve(process.cwd(), "dist", "web"),
      path.resolve(process.cwd(), "public"),
    ];

    for (const forbidden of forbiddenRoots) {
      if (isSamePath(resolvedRoot, forbidden) || isStrictlyInside(forbidden, resolvedRoot)) {
        throw new Error(
          "MEDIA_STORAGE_DIR must be located outside public web and Astro build directories"
        );
      }
    }

    this.storageRoot = resolvedRoot;
    this.tmpDir = path.join(this.storageRoot, "tmp");
    this.maxConcurrentUploads = limits.maxConcurrentUploads;
  }

  /**
   * Initializes private media directories (`0700` on POSIX hosts; ignored safely on Windows).
   */
  public async ensureDirectories(): Promise<void> {
    await fs.mkdir(this.storageRoot, { recursive: true, mode: 0o700 });
    await fs.mkdir(this.tmpDir, { recursive: true, mode: 0o700 });
    for (const bucket of BUCKETS) {
      await fs.mkdir(path.join(this.storageRoot, bucket), { recursive: true, mode: 0o700 });
    }
  }

  /**
   * Acquires an upload concurrency slot synchronously before reading a multipart stream.
   */
  public acquireUploadSlot(): () => void {
    if (this.activeUploads >= this.maxConcurrentUploads) {
      throw new MediaError(
        429,
        "UPLOAD_CONCURRENCY_LIMIT",
        "Too many concurrent media uploads. Please retry shortly."
      );
    }
    this.activeUploads += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activeUploads = Math.max(0, this.activeUploads - 1);
    };
  }

  public getActiveUploadCount(): number {
    return this.activeUploads;
  }

  /**
   * Resolves a validated `storageKey` into an absolute path strictly contained inside `storageRoot`.
   */
  public resolveStorageKeyPath(storageKey: string): string {
    if (!isValidStorageKey(storageKey)) {
      throw new MediaError(400, "INVALID_STORAGE_KEY", "Invalid media storage identifier");
    }
    const resolved = path.resolve(this.storageRoot, storageKey);
    if (!isStrictlyInside(this.storageRoot, resolved)) {
      throw new MediaError(400, "INVALID_STORAGE_KEY", "Invalid media storage identifier");
    }
    return resolved;
  }

  /**
   * Streams an incoming file readable directly into an isolated `.part` temporary file while
   * enforcing a strict byte ceiling. Automatically unlinks partial files on limit breach or abort.
   */
  public async stageStreamToTempFile(
    sourceStream: Readable & { truncated?: boolean },
    maxBytes: number
  ): Promise<{ tempFilePath: string; bytesWritten: number }> {
    await this.ensureDirectories();
    const tempFilePath = path.join(this.tmpDir, `${crypto.randomUUID()}.part`);

    let bytesWritten = 0;
    const byteLimiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytesWritten += chunk.byteLength;
        if (bytesWritten > maxBytes) {
          callback(
            new MediaError(
              413,
              "FILE_TOO_LARGE",
              `Uploaded file exceeds the maximum allowed size (${maxBytes} bytes)`
            )
          );
          return;
        }
        callback(null, chunk);
      },
    });

    const writeStream = fsSync.createWriteStream(tempFilePath, { flags: "wx", mode: 0o600 });

    try {
      await pipeline(sourceStream, byteLimiter, writeStream);

      if (sourceStream.truncated) {
        throw new MediaError(
          413,
          "FILE_TOO_LARGE",
          `Uploaded file exceeds the maximum allowed size (${maxBytes} bytes)`
        );
      }

      if (bytesWritten === 0) {
        throw new MediaError(400, "EMPTY_FILE", "Uploaded file must not be empty");
      }

      return { tempFilePath, bytesWritten };
    } catch (error) {
      await this.safeUnlinkPath(tempFilePath);
      throw error;
    }
  }

  /**
   * Atomically moves a validated temporary file into its final bucket location.
   */
  public async commitTempFile(tempFilePath: string, storageKey: string): Promise<void> {
    if (!isStrictlyInside(this.tmpDir, path.resolve(tempFilePath))) {
      throw new MediaError(400, "INVALID_TEMP_PATH", "Invalid temporary media path");
    }
    const targetPath = this.resolveStorageKeyPath(storageKey);
    await this.assertNoSymlinkParent(targetPath);
    await fs.rename(tempFilePath, targetPath);
  }

  /**
   * Safely deletes a stored media file by validated `storageKey` without following symlinks.
   */
  public async deleteStoredFile(storageKey: string): Promise<void> {
    const targetPath = this.resolveStorageKeyPath(storageKey);
    try {
      await this.assertNoSymlinkParent(targetPath);
      const stat = await fs.lstat(targetPath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        throw new MediaError(400, "UNSAFE_STORAGE_TARGET", "Refusing to unlink non-regular media entry");
      }
      await fs.unlink(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        return;
      }
      throw error;
    }
  }

  public async safeUnlinkPath(filePath: string): Promise<void> {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
        // Swallow cleanup error after failing primary operation; caller logs safely.
      }
    }
  }

  /**
   * Opens and verifies a stored file for safe streaming:
   * - Validates `storageKey` format and containment.
   * - Rejects symlinks on parent directory and file (`lstat`).
   * - Confirms resolved realpath stays strictly inside the canonical `storageRoot`.
   */
  public async resolveVerifiedReadableFile(storageKey: string): Promise<{
    filePath: string;
    sizeBytes: number;
  }> {
    const targetPath = this.resolveStorageKeyPath(storageKey);
    await this.assertNoSymlinkParent(targetPath);

    let fileLstat: fsSync.Stats;
    try {
      fileLstat = await fs.lstat(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        throw new MediaError(404, "MEDIA_FILE_MISSING", "Media resource not found");
      }
      throw error;
    }

    if (fileLstat.isSymbolicLink() || !fileLstat.isFile()) {
      throw new MediaError(404, "MEDIA_FILE_INVALID", "Media resource not found");
    }

    const [realRoot, realTarget] = await Promise.all([
      fs.realpath(this.storageRoot),
      fs.realpath(targetPath),
    ]);
    if (!isStrictlyInside(realRoot, realTarget)) {
      throw new MediaError(404, "MEDIA_FILE_INVALID", "Media resource not found");
    }

    return {
      filePath: realTarget,
      sizeBytes: fileLstat.size,
    };
  }

  private async assertNoSymlinkParent(targetPath: string): Promise<void> {
    const parentDir = path.dirname(targetPath);
    const parentStat = await fs.lstat(parentDir);
    if (parentStat.isSymbolicLink() || !parentStat.isDirectory()) {
      throw new MediaError(500, "UNSAFE_STORAGE_DIR", "Media storage directory is invalid");
    }
  }
}

export interface StreamMediaReplyOptions {
  request: FastifyRequest;
  reply: FastifyReply;
  storage: PrivateMediaStorage;
  storageKey: string;
  mimeType: AllowedMediaMime;
  originalFilename: string;
  disposition: "inline" | "attachment";
  supportRange: boolean;
  cacheControl: string;
  noindex?: boolean;
}

/**
 * Streams a verified private media file over HTTP with strict security headers,
 * RFC 6266 `Content-Disposition`, and RFC 9110 `Range` support (`206` / `416`) for videos.
 */
export async function streamMediaFileResponse(options: StreamMediaReplyOptions): Promise<void> {
  const {
    request,
    reply,
    storage,
    storageKey,
    mimeType,
    originalFilename,
    disposition,
    supportRange,
    cacheControl,
    noindex = false,
  } = options;

  const { filePath, sizeBytes } = await storage.resolveVerifiedReadableFile(storageKey);

  let selectedRange: { start: number; end: number } | null = null;
  if (supportRange) {
    reply.header("Accept-Ranges", "bytes");
    const rangeHeader = request.headers.range;

    if (typeof rangeHeader === "string" && rangeHeader.trim().length > 0) {
      const parsed = parseRange(sizeBytes, rangeHeader);
      const combined = parsed.ranges.length > 0 ? combineRanges(parsed.ranges) : [];

      if (parsed.type !== "bytes" || parsed.code !== 0 || combined.length !== 1) {
        // Reject unsatisfiable, malformed, or multi-range requests cleanly (RFC 9110 §14.2)
        // before setting binary Content-Type/Content-Disposition headers.
        reply.header("X-Content-Type-Options", "nosniff");
        reply.header("Cache-Control", "private, no-store");
        reply.header("Content-Range", `bytes */${sizeBytes}`);
        if (noindex) {
          reply.header("X-Robots-Tag", "noindex, nofollow");
        }
        await reply.code(416).send({ error: "Requested range not satisfiable" });
        return;
      }

      selectedRange = combined[0]!;
    }
  } else {
    reply.header("Accept-Ranges", "none");
  }

  // Strict security headers on all successful (200 / 206) media responses.
  reply.header("Content-Type", mimeType);
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Cache-Control", cacheControl);
  reply.header(
    "Content-Disposition",
    createContentDisposition(originalFilename, { type: disposition })
  );

  if (mimeType === "application/pdf") {
    reply.header(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'self'; object-src 'self'"
    );
  } else {
    reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
  }

  if (noindex) {
    reply.header("X-Robots-Tag", "noindex, nofollow");
  }

  if (selectedRange) {
    const { start, end } = selectedRange;
    const chunkLength = end - start + 1;
    reply.header("Content-Range", `bytes ${start}-${end}/${sizeBytes}`);
    reply.header("Content-Length", String(chunkLength));
    const stream = fsSync.createReadStream(filePath, { start, end });
    await reply.code(206).send(stream);
    return;
  }

  reply.header("Content-Length", String(sizeBytes));
  const stream = fsSync.createReadStream(filePath);
  await reply.code(200).send(stream);
}

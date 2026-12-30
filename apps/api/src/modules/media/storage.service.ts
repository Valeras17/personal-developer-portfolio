import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { MediaKind } from "@portfolio/shared";
import { AppError } from "../../middleware/error-handler.js";
import type { CanonicalExtension } from "./magic-bytes.js";

const STRICT_STORAGE_KEY_REGEX =
  /^(image|video|document|cv)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|webm|pdf)$/;

export interface ResolvedMediaFile {
  realPath: string;
  size: number;
  mtimeMs: number;
  etag: string;
}

export class StorageKeyExistsError extends Error {
  constructor(storageKey: string) {
    super(`Storage key already exists: ${storageKey}`);
    this.name = "StorageKeyExistsError";
  }
}

export function isValidStorageKey(storageKey: string): boolean {
  return STRICT_STORAGE_KEY_REGEX.test(storageKey);
}

/**
 * Local filesystem media storage with strict root containment, symlink escape
 * prevention, unpredictable UUID storage keys, and exclusive file creation.
 */
export class LocalMediaStorageService {
  private readonly rootDir: string;
  private readonly tmpDir: string;

  constructor(storageRootDir: string) {
    if (!storageRootDir || !storageRootDir.trim()) {
      throw new Error("MEDIA_STORAGE_DIR is required.");
    }
    this.rootDir = path.resolve(storageRootDir);
    this.tmpDir = path.join(this.rootDir, ".tmp");
  }

  public getRootDir(): string {
    return this.rootDir;
  }

  public getTempDir(): string {
    return this.tmpDir;
  }

  public async ensureDirectories(): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    await fs.mkdir(this.tmpDir, { recursive: true });
    for (const sub of ["image", "video", "document", "cv"] as const) {
      await fs.mkdir(path.join(this.rootDir, sub), { recursive: true });
    }
  }

  public ensureTempDirSync(): string {
    fsSync.mkdirSync(this.tmpDir, { recursive: true });
    return this.tmpDir;
  }

  public generateStorageKey(kind: MediaKind, canonicalExt: CanonicalExtension): string {
    return `${kind}/${crypto.randomUUID()}${canonicalExt}`;
  }

  private resolveSafePath(storageKey: string): string {
    if (!isValidStorageKey(storageKey)) {
      throw new AppError(400, "INVALID_STORAGE_KEY", "Invalid media storage key format.");
    }

    const resolved = path.resolve(this.rootDir, storageKey);
    const rootPrefix = this.rootDir.endsWith(path.sep)
      ? this.rootDir
      : `${this.rootDir}${path.sep}`;
    if (!resolved.startsWith(rootPrefix)) {
      throw new AppError(400, "INVALID_STORAGE_KEY", "Resolved media path escapes storage root.");
    }

    return resolved;
  }

  /**
   * Moves a verified temporary upload into its permanent storage key using exclusive
   * creation so existing files can never be overwritten. Always removes the temp file.
   */
  public async promoteTempFile(tempPath: string, storageKey: string): Promise<void> {
    await this.ensureDirectories();
    const destPath = this.resolveSafePath(storageKey);

    try {
      try {
        // Hard-link is atomic and fails with EEXIST if destPath already exists.
        await fs.link(tempPath, destPath);
      } catch (err: unknown) {
        const code = (err as { code?: string }).code;
        if (code === "EEXIST") {
          throw new StorageKeyExistsError(storageKey);
        }
        if (code === "EXDEV" || code === "EPERM" || code === "ENOTSUP") {
          // Cross-filesystem fallback using exclusive wx file handle + streaming copy.
          await this.exclusiveStreamCopy(tempPath, destPath, storageKey);
        } else {
          throw err;
        }
      }
    } finally {
      await this.safeUnlink(tempPath);
    }
  }

  private async exclusiveStreamCopy(
    srcPath: string,
    destPath: string,
    storageKey: string,
  ): Promise<void> {
    let destHandle: fs.FileHandle | null = null;
    try {
      destHandle = await fs.open(destPath, "wx");
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "EEXIST") {
        throw new StorageKeyExistsError(storageKey);
      }
      throw err;
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const readStream = fsSync.createReadStream(srcPath);
        const writeStream = destHandle!.createWriteStream({ autoClose: false });

        readStream.on("error", reject);
        writeStream.on("error", reject);
        writeStream.on("finish", resolve);
        readStream.pipe(writeStream);
      });
    } catch (err) {
      await destHandle.close().catch(() => {});
      await this.safeUnlink(destPath);
      throw err;
    }
    await destHandle.close();
  }

  /**
   * Resolves and stats a stored file while defending against path traversal and symlinks
   * escaping the configured storage root. Returns null if the file does not exist.
   */
  public async resolveAndStat(storageKey: string): Promise<ResolvedMediaFile | null> {
    if (!isValidStorageKey(storageKey)) {
      return null;
    }

    const candidatePath = this.resolveSafePath(storageKey);

    let linkStat: fsSync.Stats;
    try {
      linkStat = await fs.lstat(candidatePath);
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "ENOENT") {
        return null;
      }
      throw err;
    }

    // Refuse symlinks and non-regular files to block symlink escape attacks.
    if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
      return null;
    }

    const [realRoot, realTarget] = await Promise.all([
      fs.realpath(this.rootDir),
      fs.realpath(candidatePath),
    ]);

    const realRootPrefix = realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`;
    if (!realTarget.startsWith(realRootPrefix)) {
      return null;
    }

    const mtimeMs = linkStat.mtimeMs;
    const etag = `"${linkStat.size}-${Math.floor(mtimeMs)}"`;

    return {
      realPath: realTarget,
      size: linkStat.size,
      mtimeMs,
      etag,
    };
  }

  public createReadStream(realPath: string, range?: { start: number; end: number }) {
    return range
      ? fsSync.createReadStream(realPath, { start: range.start, end: range.end })
      : fsSync.createReadStream(realPath);
  }

  public async deleteFile(storageKey: string): Promise<void> {
    if (!isValidStorageKey(storageKey)) {
      return;
    }
    const targetPath = this.resolveSafePath(storageKey);
    await this.safeUnlink(targetPath);
  }

  public async safeUnlink(filePath: string): Promise<void> {
    try {
      await fs.unlink(filePath);
    } catch (err: unknown) {
      if ((err as { code?: string }).code !== "ENOENT") {
        throw err;
      }
    }
  }
}

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isIfRangeSatisfied, parseSingleByteRange } from "./http-range.js";
import { detectFileSignatureFromBuffer, validateAndNormalizeFilename } from "./magic-bytes.js";
import {
  isValidStorageKey,
  LocalMediaStorageService,
  StorageKeyExistsError,
} from "./storage.service.js";
import {
  makeJpegFixture,
  makeMp4Fixture,
  makePdfFixture,
  makePngFixture,
  makeWebmFixture,
  makeWebpFixture,
} from "./media.fixtures.js";

describe("Magic-byte detection, filename validation, storage safety & HTTP Range", () => {
  const tempRoots: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const dir of tempRoots.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("detects supported image, video, and PDF signatures and rejects SVG/executables/empty data", () => {
    expect(detectFileSignatureFromBuffer(makePngFixture())?.mimeType).toBe("image/png");
    expect(detectFileSignatureFromBuffer(makeJpegFixture())?.mimeType).toBe("image/jpeg");
    expect(detectFileSignatureFromBuffer(makeWebpFixture())?.mimeType).toBe("image/webp");
    expect(detectFileSignatureFromBuffer(makeMp4Fixture())?.mimeType).toBe("video/mp4");
    expect(detectFileSignatureFromBuffer(makeWebmFixture())?.mimeType).toBe("video/webm");
    expect(detectFileSignatureFromBuffer(makePdfFixture())?.mimeType).toBe("application/pdf");

    // Unsafe / unsupported signatures rejected
    expect(
      detectFileSignatureFromBuffer(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")),
    ).toBeNull();
    expect(detectFileSignatureFromBuffer(Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]))).toBeNull(); // PE/EXE
    expect(detectFileSignatureFromBuffer(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02]))).toBeNull(); // ELF
    expect(detectFileSignatureFromBuffer(Buffer.from("#!/bin/sh\nrm -rf /\n"))).toBeNull();
    expect(detectFileSignatureFromBuffer(Buffer.alloc(0))).toBeNull();
  });

  it("rejects path traversal filenames and normalizes valid filenames safely", () => {
    expect(validateAndNormalizeFilename("architecture-v1.png")).toBe("architecture-v1.png");
    expect(() => validateAndNormalizeFilename("../etc/passwd.png")).toThrow();
    expect(() => validateAndNormalizeFilename("..\\windows\\win.png")).toThrow();
    expect(() => validateAndNormalizeFilename("sub/dir/file.pdf")).toThrow();
    expect(() => validateAndNormalizeFilename("bad\0file.png")).toThrow();
    expect(() => validateAndNormalizeFilename("   ")).toThrow();
  });

  it("enforces strict storage key format, exclusive writes (no overwrite), and symlink defense", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "portfolio-media-unit-"));
    tempRoots.push(root);

    const storage = new LocalMediaStorageService(root);
    await storage.ensureDirectories();

    const key = storage.generateStorageKey("image", ".png");
    expect(isValidStorageKey(key)).toBe(true);
    expect(isValidStorageKey("../escape.png")).toBe(false);
    expect(isValidStorageKey("image/not-a-uuid.png")).toBe(false);
    expect(isValidStorageKey("image/00000000-0000-0000-0000-000000000000.svg")).toBe(false);

    // Promote first file
    const tmp1 = path.join(storage.getTempDir(), "t1.tmp");
    await fs.writeFile(tmp1, makePngFixture(20));
    await storage.promoteTempFile(tmp1, key);

    const resolved = await storage.resolveAndStat(key);
    expect(resolved).not.toBeNull();
    expect(resolved!.size).toBe(28);

    // Duplicate storage key must fail exclusively without overwriting existing file
    const tmp2 = path.join(storage.getTempDir(), "t2.tmp");
    await fs.writeFile(tmp2, makePngFixture(100));
    await expect(storage.promoteTempFile(tmp2, key)).rejects.toThrow(StorageKeyExistsError);

    // Original file size unchanged & temp file cleaned up
    expect((await storage.resolveAndStat(key))?.size).toBe(28);
    await expect(fs.access(tmp2)).rejects.toThrow();

    // Symlink escape defense (when OS permits symlink creation)
    const outsideFile = path.join(os.tmpdir(), `outside-${Date.now()}.png`);
    await fs.writeFile(outsideFile, makePngFixture(10));
    const symlinkKey = storage.generateStorageKey("image", ".png");
    const symlinkPath = path.join(root, symlinkKey);
    try {
      await fs.symlink(outsideFile, symlinkPath);
      expect(await storage.resolveAndStat(symlinkKey)).toBeNull();
    } catch {
      // Unprivileged Windows environments may disallow symlinks (EPERM); lstat/realpath guard still active.
    } finally {
      await fs.unlink(outsideFile).catch(() => {});
    }
  });

  it("falls back to exclusive copy when fs.link is denied with EACCES (Android SELinux) while preserving non-overwrite and error propagation", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "portfolio-media-eacces-"));
    tempRoots.push(root);

    const storage = new LocalMediaStorageService(root);
    await storage.ensureDirectories();

    const eaccesLinkErr = Object.assign(new Error("EACCES: permission denied, link"), {
      code: "EACCES",
      syscall: "link",
    });
    const linkSpy = vi.spyOn(fs, "link").mockRejectedValue(eaccesLinkErr);

    const pdfPayload = makePdfFixture();
    const key = storage.generateStorageKey("cv", ".pdf");
    const tmp1 = path.join(storage.getTempDir(), "cv-eacces-1.tmp");
    await fs.writeFile(tmp1, pdfPayload);

    await storage.promoteTempFile(tmp1, key);
    expect(linkSpy).toHaveBeenCalledTimes(1);

    // Destination exists with exact bytes and temp file is removed
    const resolved = await storage.resolveAndStat(key);
    expect(resolved).not.toBeNull();
    expect(resolved!.size).toBe(pdfPayload.length);
    const storedBytes = await fs.readFile(resolved!.realPath);
    expect(storedBytes.equals(pdfPayload)).toBe(true);
    await expect(fs.access(tmp1)).rejects.toThrow();

    // Duplicate promotion under EACCES fallback must still refuse overwrite with StorageKeyExistsError
    const tmp2 = path.join(storage.getTempDir(), "cv-eacces-2.tmp");
    await fs.writeFile(tmp2, Buffer.concat([pdfPayload, Buffer.from("extra-bytes")]));
    await expect(storage.promoteTempFile(tmp2, key)).rejects.toThrow(StorageKeyExistsError);
    expect((await storage.resolveAndStat(key))?.size).toBe(pdfPayload.length);
    await expect(fs.access(tmp2)).rejects.toThrow();

    // Genuine destination copy failure must still propagate and clean up temp file
    const copyErr = Object.assign(new Error("EACCES: destination read-only"), {
      code: "EACCES",
      syscall: "copyfile",
    });
    vi.spyOn(fs, "copyFile").mockRejectedValueOnce(copyErr);
    const key3 = storage.generateStorageKey("cv", ".pdf");
    const tmp3 = path.join(storage.getTempDir(), "cv-eacces-3.tmp");
    await fs.writeFile(tmp3, pdfPayload);
    await expect(storage.promoteTempFile(tmp3, key3)).rejects.toThrow(/destination read-only/);
    await expect(fs.access(tmp3)).rejects.toThrow();
  });

  it("parses single HTTP byte ranges accurately and rejects invalid or multi-range headers", () => {
    expect(parseSingleByteRange(undefined, 100)).toEqual({ kind: "none" });
    // First byte
    expect(parseSingleByteRange("bytes=0-0", 100)).toEqual({
      kind: "valid",
      start: 0,
      end: 0,
      contentLength: 1,
    });
    // Last byte
    expect(parseSingleByteRange("bytes=99-99", 100)).toEqual({
      kind: "valid",
      start: 99,
      end: 99,
      contentLength: 1,
    });
    // Open-ended range
    expect(parseSingleByteRange("bytes=80-", 100)).toEqual({
      kind: "valid",
      start: 80,
      end: 99,
      contentLength: 20,
    });
    // Suffix range
    expect(parseSingleByteRange("bytes=-15", 100)).toEqual({
      kind: "valid",
      start: 85,
      end: 99,
      contentLength: 15,
    });
    // End clamped beyond file size
    expect(parseSingleByteRange("bytes=90-500", 100)).toEqual({
      kind: "valid",
      start: 90,
      end: 99,
      contentLength: 10,
    });

    // Unsatisfiable & invalid ranges
    expect(parseSingleByteRange("bytes=100-120", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseSingleByteRange("bytes=50-20", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseSingleByteRange("bytes=-0", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseSingleByteRange("bytes=abc-def", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseSingleByteRange("items=0-10", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseSingleByteRange("bytes=0-5, 10-15", 100)).toEqual({ kind: "unsatisfiable" });

    // If-Range evaluation
    const etag = '"100-1700000000000"';
    const mtimeMs = 1_700_000_000_500;
    expect(isIfRangeSatisfied(undefined, etag, mtimeMs)).toBe(true);
    expect(isIfRangeSatisfied(etag, etag, mtimeMs)).toBe(true);
    expect(isIfRangeSatisfied('"100-999"', etag, mtimeMs)).toBe(false);
    expect(isIfRangeSatisfied(`W/${etag}`, etag, mtimeMs)).toBe(false);
    expect(isIfRangeSatisfied(new Date(mtimeMs).toUTCString(), etag, mtimeMs)).toBe(true);
    expect(isIfRangeSatisfied(new Date(mtimeMs - 10_000).toUTCString(), etag, mtimeMs)).toBe(false);
  });
});

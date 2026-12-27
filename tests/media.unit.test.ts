import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { fileTypeFromBuffer } from "file-type";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  generateStorageKey,
  inspectAndSanitizeStagedFile,
  isValidStorageKey,
  MediaError,
  PrivateMediaStorage,
  sanitizeImageBuffer,
  sanitizeOriginalFilename,
} from "../src/server/modules/media/index.js";
import {
  createTestJpeg,
  createTestMp4,
  createTestPdf,
  createTestPng,
  createTestWebm,
  createTestWebp,
} from "./helpers/media-fixtures.js";

describe("Media Storage, Sanitization & Validation (Unit)", () => {
  let tmpRoot: string;

  beforeAll(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "portfolio-media-unit-"));
  });

  afterAll(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  describe("Lossless raster image EXIF/metadata sanitization", () => {
    it("strips EXIF/IPTC/COM metadata from JPEG while preserving JFIF validity and dimensions", async () => {
      const secretExif = "GPS_LAT_47_0105_SECRET_CAMERA_SERIAL_9988";
      const secretComment = "INTERNAL_COMMENT_SECRET";
      const secretIptc = "INTERNAL_IPTC_SECRET";
      const jpeg = createTestJpeg({
        width: 320,
        height: 240,
        exifPayload: secretExif,
        commentPayload: secretComment,
        iptcPayload: secretIptc,
      });

      const result = sanitizeImageBuffer(jpeg, "image/jpeg");
      expect(result.strippedMetadata).toBe(true);
      expect(result.width).toBe(320);
      expect(result.height).toBe(240);
      expect(result.buffer.toString("latin1")).not.toContain(secretExif);
      expect(result.buffer.toString("latin1")).not.toContain(secretComment);
      expect(result.buffer.toString("latin1")).not.toContain(secretIptc);

      const detected = await fileTypeFromBuffer(result.buffer);
      expect(detected?.mime).toBe("image/jpeg");
    });

    it("strips eXIf, tEXt, and trailing polyglot bytes from PNG while preserving dimensions", async () => {
      const secretExif = "PNG_EXIF_GPS_SECRET_5544";
      const secretText = "PNG_TEXT_SECRET_AUTHOR";
      const png = createTestPng({
        width: 12,
        height: 7,
        exifPayload: secretExif,
        textPayload: secretText,
        trailingBytes: Buffer.from("<script>alert(1)</script>", "utf8"),
      });

      const result = sanitizeImageBuffer(png, "image/png");
      expect(result.strippedMetadata).toBe(true);
      expect(result.width).toBe(12);
      expect(result.height).toBe(7);
      expect(result.buffer.toString("latin1")).not.toContain(secretExif);
      expect(result.buffer.toString("latin1")).not.toContain(secretText);
      expect(result.buffer.toString("latin1")).not.toContain("<script>");

      const detected = await fileTypeFromBuffer(result.buffer);
      expect(detected?.mime).toBe("image/png");
    });

    it("strips EXIF and XMP chunks from WebP, clears VP8X flags, and updates RIFF size", async () => {
      const secretExif = "WEBP_EXIF_LOCATION_SECRET";
      const secretXmp = "<x:xmpmeta>SECRET_XMP_PROFILE</x:xmpmeta>";
      const webp = createTestWebp({
        width: 24,
        height: 18,
        exifPayload: secretExif,
        xmpPayload: secretXmp,
      });

      const result = sanitizeImageBuffer(webp, "image/webp");
      expect(result.strippedMetadata).toBe(true);
      expect(result.width).toBe(24);
      expect(result.height).toBe(18);
      expect(result.buffer.toString("latin1")).not.toContain(secretExif);
      expect(result.buffer.toString("latin1")).not.toContain(secretXmp);
      expect(result.buffer.readUInt32LE(4)).toBe(result.buffer.length - 8);
      // VP8X flags byte at offset 12 (RIFF header) + 8 (chunk header) = 20 must have EXIF(0x08)|XMP(0x04) cleared.
      expect(result.buffer[20]! & 0x0c).toBe(0);

      const detected = await fileTypeFromBuffer(result.buffer);
      expect(detected?.mime).toBe("image/webp");
    });

    it("rejects malformed or truncated raster images", () => {
      const truncatedJpeg = createTestJpeg({ omitEoi: true });
      expect(() => sanitizeImageBuffer(truncatedJpeg, "image/jpeg")).toThrow(MediaError);

      const truncatedPng = createTestPng().subarray(0, 20);
      expect(() => sanitizeImageBuffer(truncatedPng, "image/png")).toThrow(MediaError);

      const payloadlessWebp = createTestWebp({ omitImagePayload: true });
      expect(() => sanitizeImageBuffer(payloadlessWebp, "image/webp")).toThrow(MediaError);
    });
  });

  describe("Filename sanitization & content/signature inspection", () => {
    it("sanitizes path traversal, Windows drive paths, null bytes, and control chars in original filenames", () => {
      expect(sanitizeOriginalFilename("../../etc/passwd.png", ".png")).toBe("passwd.png");
      expect(sanitizeOriginalFilename("C:\\Windows\\System32\\evil.pdf", ".pdf")).toBe("evil.pdf");
      expect(sanitizeOriginalFilename("cv\r\nX-Injected: 1\0.pdf", ".pdf")).toBe("cvX-Injected 1.pdf");
      expect(sanitizeOriginalFilename("...hidden.webp", ".webp")).toBe("hidden.webp");
      expect(sanitizeOriginalFilename("../../../", ".jpg")).toBe("file.jpg");
      expect(sanitizeOriginalFilename(undefined, ".pdf")).toBe("file.pdf");
    });

    it("accepts valid JPEG, PNG, WebP, MP4, WebM, and PDF staged files", async () => {
      const cases = [
        {
          name: "photo.jpg",
          mime: "image/jpeg",
          category: "image" as const,
          bytes: createTestJpeg({ width: 20, height: 15, exifPayload: "SECRET_EXIF" }),
          expectedMime: "image/jpeg",
        },
        {
          name: "shot.png",
          mime: "image/png",
          category: "image" as const,
          bytes: createTestPng({ width: 8, height: 6 }),
          expectedMime: "image/png",
        },
        {
          name: "card.webp",
          mime: "image/webp",
          category: "image" as const,
          bytes: createTestWebp({ width: 10, height: 8 }),
          expectedMime: "image/webp",
        },
        {
          name: "demo.mp4",
          mime: "video/mp4",
          category: "video" as const,
          bytes: createTestMp4(),
          expectedMime: "video/mp4",
        },
        {
          name: "clip.webm",
          mime: "video/webm",
          category: "video" as const,
          bytes: createTestWebm(),
          expectedMime: "video/webm",
        },
        {
          name: "slides.pdf",
          mime: "application/pdf",
          category: "pdf" as const,
          bytes: createTestPdf(),
          expectedMime: "application/pdf",
        },
      ];

      for (const c of cases) {
        const filePath = path.join(tmpRoot, `valid-${c.name}`);
        await fs.writeFile(filePath, c.bytes);
        const result = await inspectAndSanitizeStagedFile({
          tempFilePath: filePath,
          expectedCategory: c.category,
          rawOriginalFilename: c.name,
          declaredClientMime: c.mime,
        });
        expect(result.canonicalMime).toBe(c.expectedMime);
        expect(result.finalSizeBytes).toBeGreaterThan(0);
      }
    });

    it("rejects SVG, HTML, spoofed MIME, mismatched extension, empty files, and malicious/obfuscated PDFs", async () => {
      const writeTmp = async (name: string, buf: Buffer): Promise<string> => {
        const filePath = path.join(tmpRoot, name);
        await fs.writeFile(filePath, buf);
        return filePath;
      };

      // 1. SVG active vector content declared as image/png
      const svgPath = await writeTmp(
        "evil.svg",
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
      );
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: svgPath,
          expectedCategory: "image",
          rawOriginalFilename: "diagram.png",
          declaredClientMime: "image/png",
        })
      ).rejects.toMatchObject({ statusCode: 415 });

      // 2. HTML polyglot with embedded %PDF-1.7 later in file
      const polyglotPath = await writeTmp(
        "polyglot.pdf",
        createTestPdf({ prefix: "<!DOCTYPE html><script>alert(1)</script>\n" })
      );
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: polyglotPath,
          expectedCategory: "pdf",
          rawOriginalFilename: "slides.pdf",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 415 });

      // 3. Spoofed client MIME (PNG bytes declared as application/pdf)
      const spoofMimePath = await writeTmp("spoof-mime.png", createTestPng());
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: spoofMimePath,
          expectedCategory: "image",
          rawOriginalFilename: "ok.png",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 415, code: "MIME_SPOOF_DETECTED" });

      // 4. Mismatched extension (real PNG bytes named fake.pdf)
      const mismatchExtPath = await writeTmp("mismatch-ext.png", createTestPng());
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: mismatchExtPath,
          expectedCategory: "image",
          rawOriginalFilename: "fake.pdf",
          declaredClientMime: "image/png",
        })
      ).rejects.toMatchObject({ statusCode: 415, code: "EXTENSION_MISMATCH" });

      // 5. Category mismatch (valid PDF uploaded to image endpoint)
      const pdfAsImgPath = await writeTmp("pdf-as-img.pdf", createTestPdf());
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: pdfAsImgPath,
          expectedCategory: "image",
          rawOriginalFilename: "doc.pdf",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 415, code: "MEDIA_CATEGORY_MISMATCH" });

      // 6. Empty file
      const emptyPath = await writeTmp("empty.bin", Buffer.alloc(0));
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: emptyPath,
          expectedCategory: "pdf",
          rawOriginalFilename: "empty.pdf",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "EMPTY_FILE" });

      // 7. Truncated PDF missing %%EOF
      const truncatedPdfPath = await writeTmp("trunc.pdf", createTestPdf({ omitEof: true }));
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: truncatedPdfPath,
          expectedCategory: "pdf",
          rawOriginalFilename: "trunc.pdf",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "MALFORMED_PDF" });

      // 8. PDF containing /JavaScript action
      const jsPdfPath = await writeTmp(
        "js.pdf",
        createTestPdf({ extraDict: "/OpenAction << /S /JavaScript /JS (app.alert(1)) >> " })
      );
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: jsPdfPath,
          expectedCategory: "pdf",
          rawOriginalFilename: "js.pdf",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "UNSAFE_PDF_CONTENT" });

      // 9. PDF with hex-obfuscated /J#61vaScript name
      const obfuscatedJsPdfPath = await writeTmp(
        "obf-js.pdf",
        createTestPdf({ extraDict: "/Names << /J#61vaScript 3 0 R >> " })
      );
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: obfuscatedJsPdfPath,
          expectedCategory: "pdf",
          rawOriginalFilename: "obf-js.pdf",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "UNSAFE_PDF_CONTENT" });

      // 10. PDF containing /Launch action
      const launchPdfPath = await writeTmp(
        "launch.pdf",
        createTestPdf({ extraDict: "/A << /S /Launch /F (cmd.exe) >> " })
      );
      await expect(
        inspectAndSanitizeStagedFile({
          tempFilePath: launchPdfPath,
          expectedCategory: "pdf",
          rawOriginalFilename: "launch.pdf",
          declaredClientMime: "application/pdf",
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "UNSAFE_PDF_CONTENT" });
    });
  });

  describe("PrivateMediaStorage containment, streaming cleanup & concurrency", () => {
    it("refuses storage roots inside public web or Astro build directories", () => {
      expect(
        () =>
          new PrivateMediaStorage({
            storageDir: path.resolve(process.cwd(), "src", "web", "media"),
            maxConcurrentUploads: 2,
          })
      ).toThrow(/outside public web/i);

      expect(
        () =>
          new PrivateMediaStorage({
            storageDir: path.resolve(process.cwd(), "dist", "web"),
            maxConcurrentUploads: 2,
          })
      ).toThrow(/outside public web/i);

      expect(
        () =>
          new PrivateMediaStorage({
            storageDir: path.resolve(process.cwd(), "public", "uploads"),
            maxConcurrentUploads: 2,
          })
      ).toThrow(/outside public web/i);
    });

    it("enforces strict UUID storageKey shape and rejects path traversal keys", () => {
      const validKey = generateStorageKey("project-assets", "png");
      expect(isValidStorageKey(validKey)).toBe(true);

      expect(isValidStorageKey("../etc/passwd")).toBe(false);
      expect(isValidStorageKey("project-assets/../../secret.png")).toBe(false);
      expect(isValidStorageKey("project-assets/not-a-uuid.png")).toBe(false);
      expect(isValidStorageKey("unknown-bucket/123e4567-e89b-12d3-a456-426614174000.png")).toBe(false);
      expect(isValidStorageKey("project-assets/123e4567-e89b-12d3-a456-426614174000.svg")).toBe(false);

      const storage = new PrivateMediaStorage({
        storageDir: path.join(tmpRoot, "keys-test"),
        maxConcurrentUploads: 2,
      });
      expect(() => storage.resolveStorageKeyPath("project-assets/../secret.png")).toThrow(MediaError);
    });

    it("cleans up partial .part files on oversized streams and mid-stream aborts", async () => {
      const storageDir = path.join(tmpRoot, "stream-cleanup");
      const storage = new PrivateMediaStorage({ storageDir, maxConcurrentUploads: 2 });
      await storage.ensureDirectories();

      // Oversized stream rejected with 413 and zero leftover .part files
      const oversizedStream = Readable.from([Buffer.alloc(1024, 0x41), Buffer.alloc(1024, 0x42)]);
      await expect(storage.stageStreamToTempFile(oversizedStream, 512)).rejects.toMatchObject({
        statusCode: 413,
        code: "FILE_TOO_LARGE",
      });

      // Interrupted / aborted stream mid-transfer
      let chunkCount = 0;
      const abortedStream = new Readable({
        read() {
          chunkCount += 1;
          if (chunkCount === 1) {
            this.push(Buffer.from("partial-bytes"));
          } else {
            this.destroy(new Error("Client connection reset"));
          }
        },
      });
      await expect(storage.stageStreamToTempFile(abortedStream, 1024 * 1024)).rejects.toThrow(
        /Client connection reset/
      );

      // Empty stream rejected with 400 and zero leftover .part files
      const emptyStream = Readable.from([]);
      await expect(storage.stageStreamToTempFile(emptyStream, 1024)).rejects.toMatchObject({
        statusCode: 400,
        code: "EMPTY_FILE",
      });

      const remainingTmp = await fs.readdir(path.join(storageDir, "tmp"));
      expect(remainingTmp).toEqual([]);
    });

    it("enforces bounded concurrent upload slots and releases cleanly", () => {
      const storage = new PrivateMediaStorage({
        storageDir: path.join(tmpRoot, "concurrency"),
        maxConcurrentUploads: 2,
      });

      const release1 = storage.acquireUploadSlot();
      const release2 = storage.acquireUploadSlot();
      expect(storage.getActiveUploadCount()).toBe(2);

      expect(() => storage.acquireUploadSlot()).toThrow(MediaError);
      try {
        storage.acquireUploadSlot();
      } catch (err) {
        expect((err as MediaError).statusCode).toBe(429);
      }

      release1();
      release1(); // Idempotent double-release must not underflow.
      expect(storage.getActiveUploadCount()).toBe(1);

      const release3 = storage.acquireUploadSlot();
      expect(storage.getActiveUploadCount()).toBe(2);
      release2();
      release3();
      expect(storage.getActiveUploadCount()).toBe(0);
    });

    it("rejects symlinks inside private media buckets when reading or deleting", async () => {
      const storageDir = path.join(tmpRoot, "symlink-test");
      const storage = new PrivateMediaStorage({ storageDir, maxConcurrentUploads: 2 });
      await storage.ensureDirectories();

      const outsideSecretPath = path.join(tmpRoot, "outside-secret.txt");
      await fs.writeFile(outsideSecretPath, "TOP_SECRET_HOST_FILE", "utf8");

      const symlinkKey = generateStorageKey("project-assets", "png");
      const symlinkPath = storage.resolveStorageKeyPath(symlinkKey);

      let symlinkCreated = false;
      try {
        await fs.symlink(outsideSecretPath, symlinkPath, "file");
        symlinkCreated = true;
      } catch (error) {
        // On Windows without Developer Mode / SeCreateSymbolicLinkPrivilege, file symlinks
        // may return EPERM; test a directory junction inside the bucket instead.
        if ((error as NodeJS.ErrnoException)?.code !== "EPERM") {
          throw error;
        }
      }

      if (symlinkCreated) {
        await expect(storage.resolveVerifiedReadableFile(symlinkKey)).rejects.toMatchObject({
          statusCode: 404,
          code: "MEDIA_FILE_INVALID",
        });
        await expect(storage.deleteStoredFile(symlinkKey)).rejects.toMatchObject({
          statusCode: 400,
          code: "UNSAFE_STORAGE_TARGET",
        });
        // Confirm the outside target file was NOT deleted or touched.
        expect(await fs.readFile(outsideSecretPath, "utf8")).toBe("TOP_SECRET_HOST_FILE");
      } else {
        // Directory junction test works without elevated Windows privileges.
        const outsideDir = path.join(tmpRoot, "outside-dir");
        await fs.mkdir(outsideDir, { recursive: true });
        await fs.writeFile(path.join(outsideDir, "00000000-0000-4000-8000-000000000001.png"), "SECRET");
        const bucketDir = path.join(storageDir, "project-assets");
        await fs.rm(bucketDir, { recursive: true, force: true });
        await fs.symlink(outsideDir, bucketDir, "junction");

        const keyViaJunction = "project-assets/00000000-0000-4000-8000-000000000001.png";
        await expect(storage.resolveVerifiedReadableFile(keyViaJunction)).rejects.toMatchObject({
          code: "UNSAFE_STORAGE_DIR",
        });
        await expect(storage.deleteStoredFile(keyViaJunction)).rejects.toMatchObject({
          code: "UNSAFE_STORAGE_DIR",
        });
      }
    });
  });
});

import { MediaError, type AllowedImageMime } from "./types.js";

export interface SanitizedImageResult {
  buffer: Buffer;
  width: number | null;
  height: number | null;
  strippedMetadata: boolean;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// PNG metadata chunks that can carry sensitive EXIF/GPS, comments, software, or timestamps.
const PNG_STRIPPED_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

// JPEG SOF markers carrying image height/width (excluding DHT 0xC4, JPG 0xC8, DAC 0xCC).
const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

// JPEG metadata markers to remove: APP1 (EXIF/XMP), APP12 (Picture Info), APP13 (IPTC/Photoshop), COM (comments).
// Preserves APP0 (JFIF), APP2 (ICC color profiles), and APP14 (Adobe color transform).
const JPEG_STRIPPED_MARKERS = new Set([0xe1, 0xec, 0xed, 0xfe]);

/**
 * Losslessly validates JPEG structure, extracts dimensions from SOF, and strips
 * EXIF/XMP (`APP1`), IPTC (`APP13`), and comment (`COM`) segments without re-encoding pixels.
 */
function sanitizeJpeg(input: Buffer): SanitizedImageResult {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded JPEG file is malformed");
  }

  const outChunks: Buffer[] = [input.subarray(0, 2)];
  let offset = 2;
  let width: number | null = null;
  let height: number | null = null;
  let strippedMetadata = false;
  let foundSos = false;

  while (offset < input.length) {
    // Skip any RFC/JPEG 0xFF fill padding bytes before the marker byte.
    if (input[offset] !== 0xff) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded JPEG has corrupt marker framing");
    }
    while (offset < input.length && input[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= input.length) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded JPEG is truncated");
    }

    const marker = input[offset]!;
    offset += 1;

    // Standalone markers (TEM / RST0..RST7 / EOI).
    if (marker === 0xd9) {
      outChunks.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      outChunks.push(Buffer.from([0xff, marker]));
      continue;
    }

    if (offset + 2 > input.length) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded JPEG segment header is truncated");
    }
    const segmentLength = input.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > input.length) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded JPEG has invalid segment length");
    }

    const segmentStart = offset - 2;
    const segmentEnd = offset + segmentLength;

    // Start of Scan: verify EOI (`FF D9`) exists at end and keep entropy-coded scan untouched.
    if (marker === 0xda) {
      foundSos = true;
      const tail = input.subarray(segmentStart);
      if (tail.length < 4 || input[input.length - 2] !== 0xff || input[input.length - 1] !== 0xd9) {
        // Scan backward past trailing zero bytes if any, otherwise reject truncated JPEG.
        let endIdx = input.length - 1;
        while (endIdx > segmentEnd && input[endIdx] === 0x00) {
          endIdx -= 1;
        }
        if (endIdx < segmentEnd + 1 || input[endIdx - 1] !== 0xff || input[endIdx] !== 0xd9) {
          throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded JPEG is missing EOI marker");
        }
        outChunks.push(input.subarray(segmentStart, endIdx + 1));
      } else {
        outChunks.push(tail);
      }
      break;
    }

    if (JPEG_SOF_MARKERS.has(marker) && segmentLength >= 7) {
      height = input.readUInt16BE(offset + 3);
      width = input.readUInt16BE(offset + 5);
    }

    if (JPEG_STRIPPED_MARKERS.has(marker)) {
      strippedMetadata = true;
    } else {
      outChunks.push(input.subarray(segmentStart, segmentEnd));
    }

    offset = segmentEnd;
  }

  if (!foundSos || !width || !height || width <= 0 || height <= 0) {
    throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded JPEG is incomplete or missing image frame");
  }

  return {
    buffer: strippedMetadata ? Buffer.concat(outChunks) : input,
    width,
    height,
    strippedMetadata,
  };
}

/**
 * Losslessly validates PNG chunk framing, extracts IHDR dimensions, and strips
 * `eXIf`, `tEXt`, `zTXt`, `iTXt`, and `tIME` metadata chunks.
 */
function sanitizePng(input: Buffer): SanitizedImageResult {
  if (input.length < 33 || !input.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded PNG file is malformed");
  }

  const outChunks: Buffer[] = [PNG_SIGNATURE];
  let offset = 8;
  let width: number | null = null;
  let height: number | null = null;
  let foundIhdr = false;
  let foundIdat = false;
  let foundIend = false;
  let strippedMetadata = false;

  while (offset < input.length) {
    if (offset + 12 > input.length) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded PNG chunk header is truncated");
    }

    const dataLength = input.readUInt32BE(offset);
    const chunkType = input.toString("ascii", offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/u.test(chunkType)) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded PNG contains an invalid chunk type");
    }

    const chunkEnd = offset + 12 + dataLength;
    if (chunkEnd > input.length) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded PNG chunk extends past end of file");
    }

    if (!foundIhdr) {
      if (chunkType !== "IHDR" || dataLength !== 13) {
        throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded PNG must begin with a valid IHDR chunk");
      }
      foundIhdr = true;
      width = input.readUInt32BE(offset + 8);
      height = input.readUInt32BE(offset + 12);
    }

    if (chunkType === "IDAT") {
      foundIdat = true;
    }

    if (PNG_STRIPPED_CHUNKS.has(chunkType)) {
      strippedMetadata = true;
    } else {
      outChunks.push(input.subarray(offset, chunkEnd));
    }

    offset = chunkEnd;
    if (chunkType === "IEND") {
      if (dataLength !== 0) {
        throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded PNG has a malformed IEND chunk");
      }
      foundIend = true;
      break;
    }
  }

  if (!foundIhdr || !foundIdat || !foundIend || !width || !height || width <= 0 || height <= 0) {
    throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded PNG is incomplete or missing pixel data");
  }

  // Strip any unexpected trailing data appended after the IEND chunk.
  const hasTrailingBytes = offset < input.length;
  const modified = strippedMetadata || hasTrailingBytes;

  return {
    buffer: modified ? Buffer.concat(outChunks) : input,
    width,
    height,
    strippedMetadata: modified,
  };
}

/**
 * Losslessly validates WebP RIFF container framing, extracts dimensions, strips
 * `EXIF` and `XMP ` chunks, clears EXIF/XMP flags in `VP8X` if present, and recalculates RIFF size.
 */
function sanitizeWebp(input: Buffer): SanitizedImageResult {
  if (
    input.length < 20 ||
    input.toString("ascii", 0, 4) !== "RIFF" ||
    input.toString("ascii", 8, 12) !== "WEBP"
  ) {
    throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded WebP file is malformed");
  }

  const declaredRiffSize = input.readUInt32LE(4);
  if (declaredRiffSize + 8 > input.length) {
    throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded WebP RIFF container is truncated");
  }

  const limitEnd = declaredRiffSize + 8;
  const header = Buffer.from(input.subarray(0, 12));
  const outChunks: Buffer[] = [header];
  let offset = 12;
  let width: number | null = null;
  let height: number | null = null;
  let hasImagePayload = false;
  let strippedMetadata = false;
  let vp8xChunkIndex = -1;

  while (offset < limitEnd) {
    if (offset + 8 > limitEnd) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded WebP chunk header is truncated");
    }

    const fourCC = input.toString("ascii", offset, offset + 4);
    const chunkSize = input.readUInt32LE(offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const chunkEnd = offset + 8 + paddedSize;

    if (chunkEnd > limitEnd) {
      throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded WebP chunk extends past RIFF size");
    }

    if (fourCC === "EXIF" || fourCC === "XMP ") {
      strippedMetadata = true;
      offset = chunkEnd;
      continue;
    }

    if (fourCC === "VP8X" && chunkSize >= 10) {
      width = 1 + (input[offset + 12]! | (input[offset + 13]! << 8) | (input[offset + 14]! << 16));
      height = 1 + (input[offset + 15]! | (input[offset + 16]! << 8) | (input[offset + 17]! << 16));
      vp8xChunkIndex = outChunks.length;
      outChunks.push(Buffer.from(input.subarray(offset, chunkEnd)));
    } else if (fourCC === "ANMF" && chunkSize >= 16) {
      hasImagePayload = true;
      outChunks.push(input.subarray(offset, chunkEnd));
    } else if (fourCC === "VP8 " && chunkSize >= 10) {
      hasImagePayload = true;
      // VP8 keyframe dimensions start at payload bytes 6..9 after 3-byte frame tag + 3-byte start code 9d 01 2a.
      if (
        input[offset + 11] === 0x9d &&
        input[offset + 12] === 0x01 &&
        input[offset + 13] === 0x2a
      ) {
        width = input.readUInt16LE(offset + 14) & 0x3fff;
        height = input.readUInt16LE(offset + 16) & 0x3fff;
      }
      outChunks.push(input.subarray(offset, chunkEnd));
    } else if (fourCC === "VP8L" && chunkSize >= 5) {
      hasImagePayload = true;
      if (input[offset + 8] === 0x2f) {
        const bits = input.readUInt32LE(offset + 9);
        width = (bits & 0x3fff) + 1;
        height = ((bits >> 14) & 0x3fff) + 1;
      }
      outChunks.push(input.subarray(offset, chunkEnd));
    } else {
      outChunks.push(input.subarray(offset, chunkEnd));
    }

    offset = chunkEnd;
  }

  if (!hasImagePayload) {
    throw new MediaError(400, "MALFORMED_IMAGE", "Uploaded WebP is missing image payload");
  }

  const hasTrailingBytes = limitEnd < input.length;
  if (!strippedMetadata && !hasTrailingBytes) {
    return { buffer: input, width, height, strippedMetadata: false };
  }

  // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) feature flags in VP8X when stripped.
  if (strippedMetadata && vp8xChunkIndex !== -1) {
    const vp8xBuf = outChunks[vp8xChunkIndex]!;
    vp8xBuf[8] = vp8xBuf[8]! & ~0x0c;
  }

  const rebuilt = Buffer.concat(outChunks);
  rebuilt.writeUInt32LE(rebuilt.length - 8, 4);
  return {
    buffer: rebuilt,
    width,
    height,
    strippedMetadata: true,
  };
}

/**
 * Validates raster image framing and strips potentially sensitive EXIF/XMP/IPTC/comment
 * metadata losslessly without native binaries or pixel re-encoding.
 */
export function sanitizeImageBuffer(
  buffer: Buffer,
  mimeType: AllowedImageMime
): SanitizedImageResult {
  switch (mimeType) {
    case "image/jpeg":
      return sanitizeJpeg(buffer);
    case "image/png":
      return sanitizePng(buffer);
    case "image/webp":
      return sanitizeWebp(buffer);
  }
}

import zlib from "node:zlib";

// Standard PNG CRC-32 table (IEEE 802.3 polynomial 0xEDB88320).
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a spec-valid PNG binary with exact `width x height` IHDR, zlib-compressed IDAT,
 * optional `eXIf`/`tEXt` metadata chunks, and optional trailing bytes.
 */
export function createTestPng(options?: {
  width?: number;
  height?: number;
  exifPayload?: string;
  textPayload?: string;
  trailingBytes?: Buffer;
}): Buffer {
  const width = options?.width ?? 4;
  const height = options?.height ?? 3;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  // Raw scanlines: 1 filter byte + width*3 RGB bytes per row.
  const rawScanlines = Buffer.alloc(height * (1 + width * 3), 0x42);
  for (let y = 0; y < height; y++) {
    rawScanlines[y * (1 + width * 3)] = 0;
  }
  const compressed = zlib.deflateSync(rawScanlines);

  const chunks: Buffer[] = [sig, makePngChunk("IHDR", ihdrData)];
  if (options?.exifPayload) {
    chunks.push(makePngChunk("eXIf", Buffer.from(options.exifPayload, "utf8")));
  }
  if (options?.textPayload) {
    chunks.push(makePngChunk("tEXt", Buffer.from(`Comment\0${options.textPayload}`, "utf8")));
  }
  chunks.push(makePngChunk("IDAT", compressed));
  chunks.push(makePngChunk("IEND", Buffer.alloc(0)));
  if (options?.trailingBytes) {
    chunks.push(options.trailingBytes);
  }
  return Buffer.concat(chunks);
}

function makeJpegSegment(marker: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(4);
  header[0] = 0xff;
  header[1] = marker;
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

/**
 * Generates a valid JPEG container with JFIF APP0, SOF0 dimensions, optional EXIF APP1 /
 * IPTC APP13 / COM metadata segments, SOS scan payload, and EOI marker.
 */
export function createTestJpeg(options?: {
  width?: number;
  height?: number;
  exifPayload?: string;
  commentPayload?: string;
  iptcPayload?: string;
  omitEoi?: boolean;
}): Buffer {
  const width = options?.width ?? 16;
  const height = options?.height ?? 12;

  const soi = Buffer.from([0xff, 0xd8]);
  // Standard JFIF APP0 header (recognized by file-type as image/jpeg).
  const app0Payload = Buffer.from([
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ]);

  const sof0Payload = Buffer.alloc(9);
  sof0Payload[0] = 8; // precision
  sof0Payload.writeUInt16BE(height, 1);
  sof0Payload.writeUInt16BE(width, 3);
  sof0Payload[5] = 1; // 1 component
  sof0Payload[6] = 1;
  sof0Payload[7] = 0x11;
  sof0Payload[8] = 0;

  const sosPayload = Buffer.from([0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]);
  const scanData = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const eoi = Buffer.from([0xff, 0xd9]);

  const parts: Buffer[] = [soi, makeJpegSegment(0xe0, app0Payload)];
  if (options?.exifPayload) {
    parts.push(
      makeJpegSegment(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "ascii"), Buffer.from(options.exifPayload, "utf8")]))
    );
  }
  if (options?.iptcPayload) {
    parts.push(makeJpegSegment(0xed, Buffer.from(options.iptcPayload, "utf8")));
  }
  if (options?.commentPayload) {
    parts.push(makeJpegSegment(0xfe, Buffer.from(options.commentPayload, "utf8")));
  }
  parts.push(makeJpegSegment(0xc0, sof0Payload));
  parts.push(makeJpegSegment(0xda, sosPayload));
  parts.push(scanData);
  if (!options?.omitEoi) {
    parts.push(eoi);
  }
  return Buffer.concat(parts);
}

function makeRiffChunk(fourCC: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(fourCC, 0, 4, "ascii");
  header.writeUInt32LE(payload.length, 4);
  const pad = payload.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  return Buffer.concat([header, payload, pad]);
}

/**
 * Generates a valid WebP RIFF container (either simple VP8L or extended VP8X with EXIF/XMP).
 */
export function createTestWebp(options?: {
  width?: number;
  height?: number;
  exifPayload?: string;
  xmpPayload?: string;
  omitImagePayload?: boolean;
}): Buffer {
  const width = options?.width ?? 10;
  const height = options?.height ?? 8;

  const vp8lPayload = Buffer.alloc(8);
  vp8lPayload[0] = 0x2f; // VP8L signature byte
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  vp8lPayload.writeUInt32LE(packed >>> 0, 1);

  const chunks: Buffer[] = [];
  const needsVp8x = Boolean(options?.exifPayload || options?.xmpPayload || options?.omitImagePayload);

  if (needsVp8x) {
    const vp8xPayload = Buffer.alloc(10, 0);
    let flags = 0;
    if (options?.exifPayload) flags |= 0x08;
    if (options?.xmpPayload) flags |= 0x04;
    vp8xPayload[0] = flags;
    const wMinus1 = width - 1;
    const hMinus1 = height - 1;
    vp8xPayload[4] = wMinus1 & 0xff;
    vp8xPayload[5] = (wMinus1 >> 8) & 0xff;
    vp8xPayload[6] = (wMinus1 >> 16) & 0xff;
    vp8xPayload[7] = hMinus1 & 0xff;
    vp8xPayload[8] = (hMinus1 >> 8) & 0xff;
    vp8xPayload[9] = (hMinus1 >> 16) & 0xff;
    chunks.push(makeRiffChunk("VP8X", vp8xPayload));
  }

  if (!options?.omitImagePayload) {
    chunks.push(makeRiffChunk("VP8L", vp8lPayload));
  }
  if (options?.exifPayload) {
    chunks.push(makeRiffChunk("EXIF", Buffer.from(options.exifPayload, "utf8")));
  }
  if (options?.xmpPayload) {
    chunks.push(makeRiffChunk("XMP ", Buffer.from(options.xmpPayload, "utf8")));
  }

  const body = Buffer.concat(chunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write("RIFF", 0, 4, "ascii");
  riffHeader.writeUInt32LE(4 + body.length, 4);
  riffHeader.write("WEBP", 8, 4, "ascii");
  return Buffer.concat([riffHeader, body]);
}

/**
 * Generates a minimal ISO Base Media MP4 container recognized by `file-type` as `video/mp4`.
 */
export function createTestMp4(payloadSize = 64): Buffer {
  // ftyp box: size=24, type="ftyp", major_brand="isom", minor_version=512, compatible="isommp42"
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // "ftyp"
    0x69, 0x73, 0x6f, 0x6d, // "isom"
    0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d, // "isom"
    0x6d, 0x70, 0x34, 0x32, // "mp42"
  ]);

  const mdatHeader = Buffer.alloc(8);
  mdatHeader.writeUInt32BE(8 + payloadSize, 0);
  mdatHeader.write("mdat", 4, 4, "ascii");

  const payload = Buffer.alloc(payloadSize);
  for (let i = 0; i < payloadSize; i++) {
    payload[i] = i % 251;
  }

  return Buffer.concat([ftyp, mdatHeader, payload]);
}

/**
 * Generates a minimal EBML WebM container recognized by `file-type` as `video/webm`.
 */
export function createTestWebm(extraBytes = 32): Buffer {
  // EBML header ID (1A 45 DF A3), size 0x9F (31 bytes), DocType element (42 82), size 0x84 (4 bytes), "webm"
  const ebmlHeader = Buffer.from([
    0x1a, 0x45, 0xdf, 0xa3,
    0x93,
    0x42, 0x86, 0x81, 0x01,
    0x42, 0xf7, 0x81, 0x01,
    0x42, 0xf2, 0x81, 0x04,
    0x42, 0xf3, 0x81, 0x08,
    0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, // DocType = "webm"
    0x42, 0x87, 0x81, 0x02,
    0x42, 0x85, 0x81, 0x02,
  ]);
  // Correct EBML VINT length (body after 5-byte prefix is 31 bytes => 0x80 | 31 = 0x9F)
  ebmlHeader[4] = 0x80 | (ebmlHeader.length - 5);

  const segment = Buffer.alloc(extraBytes, 0x55);
  return Buffer.concat([ebmlHeader, segment]);
}

/**
 * Generates a minimal spec-valid PDF 1.7 document, with optional injection for security tests.
 */
export function createTestPdf(options?: {
  bodyText?: string;
  extraDict?: string;
  omitEof?: boolean;
  prefix?: string;
}): Buffer {
  const prefix = options?.prefix ?? "";
  const bodyText = options?.bodyText ?? "Portfolio Document Content";
  const extraDict = options?.extraDict ?? "";
  const eof = options?.omitEof ? "" : "%%EOF\n";

  const content = `${prefix}%PDF-1.7
1 0 obj
<< /Type /Catalog /Pages 2 0 R ${extraDict}>>
endobj
2 0 obj
<< /Type /Pages /Count 0 /Kids [] >>
endobj
% ${bodyText}
trailer
<< /Root 1 0 R >>
${eof}`;
  return Buffer.from(content, "latin1");
}

/**
 * Builds an RFC 7578 `multipart/form-data` request payload and `Content-Type` header
 * for Fastify `app.inject()` integration testing.
 */
export function buildMultipartPayload(options: {
  fields?: Record<string, string>;
  files?: Array<{
    fieldName?: string;
    filename: string;
    contentType: string;
    content: Buffer;
  }>;
}): { payload: Buffer; headers: Record<string, string> } {
  const boundary = "----PortfolioTestBoundary7MA4YWxkTrZu0gW";
  const chunks: Buffer[] = [];

  for (const [name, value] of Object.entries(options.fields ?? {})) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
        "utf8"
      )
    );
  }

  for (const file of options.files ?? []) {
    const fieldName = file.fieldName ?? "file";
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
        "utf8"
      )
    );
    chunks.push(file.content);
    chunks.push(Buffer.from("\r\n", "utf8"));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`, "utf8"));

  return {
    payload: Buffer.concat(chunks),
    headers: {
      "content-type": `multipart/form-data; boundary=${boundary}`,
    },
  };
}

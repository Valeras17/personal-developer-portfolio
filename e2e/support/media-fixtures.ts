import zlib from "node:zlib";

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i]!;
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

/**
 * Generates a valid renderable PNG image in Architectural Blueprint Light colors
 * so browser screenshots display crisp media previews without external assets.
 */
export function makeValidPngBuffer(width = 640, height = 360): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + width * 3;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      const isBorder = x < 8 || y < 8 || x >= width - 8 || y >= height - 8;
      const isGrid = x % 40 === 0 || y % 40 === 0;
      const isAccentBar = y >= 28 && y <= 44 && x >= 32 && x <= 210;
      const isPanel = x >= 32 && x <= width - 32 && y >= 72 && y <= height - 36;
      const isPanelEdge =
        isPanel && (x === 32 || x === width - 32 || y === 72 || y === height - 36);
      const isAccentBlock = x >= 56 && x <= 240 && y >= 104 && y <= 248;

      if (isAccentBar || isAccentBlock) {
        // Blueprint Cobalt (#1d4ed8)
        raw[px] = 0x1d;
        raw[px + 1] = 0x4e;
        raw[px + 2] = 0xd8;
      } else if (isBorder || isPanelEdge) {
        // Structural border (#94a3b8)
        raw[px] = 0x94;
        raw[px + 1] = 0xa3;
        raw[px + 2] = 0xb8;
      } else if (isGrid) {
        // Hairline grid (#dbeafe)
        raw[px] = 0xdb;
        raw[px + 1] = 0xea;
        raw[px + 2] = 0xfe;
      } else if (isPanel) {
        // White sheet (#ffffff)
        raw[px] = 0xff;
        raw[px + 1] = 0xff;
        raw[px + 2] = 0xff;
      } else {
        // Cool Alabaster canvas (#f8fafc)
        raw[px] = 0xf8;
        raw[px + 1] = 0xfa;
        raw[px + 2] = 0xfc;
      }
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Generates a valid ISO-BMFF MP4 container payload passing 64-byte magic-byte
 * validation and large enough for byte-range seeking tests (`206 Partial Content`).
 */
export function makeValidMp4Buffer(payloadBytes = 16_384): Buffer {
  const ftyp = Buffer.alloc(24);
  ftyp.writeUInt32BE(24, 0);
  ftyp.write("ftyp", 4, "ascii");
  ftyp.write("isom", 8, "ascii");
  ftyp.writeUInt32BE(0x200, 12);
  ftyp.write("isom", 16, "ascii");
  ftyp.write("mp41", 20, "ascii");

  const mdatSize = 8 + payloadBytes;
  const mdatHeader = Buffer.alloc(8);
  mdatHeader.writeUInt32BE(mdatSize, 0);
  mdatHeader.write("mdat", 4, "ascii");

  const mdatPayload = Buffer.alloc(payloadBytes);
  for (let i = 0; i < payloadBytes; i++) {
    mdatPayload[i] = i & 0xff;
  }

  return Buffer.concat([ftyp, mdatHeader, mdatPayload]);
}

/**
 * Generates a minimal valid multi-object PDF 1.4 document with properly computed xref offsets.
 */
export function makeValidPdfBuffer(title = "Portfolio Document"): Buffer {
  const safeText = title.replace(/[()\\]/g, " ");
  const streamBody = `BT /F1 18 Tf 54 720 Td (${safeText}) Tj ET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, "ascii")} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n", "ascii")];
  const offsets: number[] = [0];
  let cursor = chunks[0]!.length;

  for (const obj of objects) {
    offsets.push(cursor);
    const buf = Buffer.from(obj, "ascii");
    chunks.push(buf);
    cursor += buf.length;
  }

  const xrefStart = cursor;
  const xrefLines = ["xref", `0 ${objects.length + 1}`, "0000000000 65535 f "];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]!).padStart(10, "0")} 00000 n `);
  }
  const trailer =
    `${xrefLines.join("\n")}\n` +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefStart}\n%%EOF\n`;

  chunks.push(Buffer.from(trailer, "ascii"));
  return Buffer.concat(chunks);
}

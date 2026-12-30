export function makePngFixture(extraBytes = 32): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, Buffer.alloc(extraBytes, 0x42)]);
}

export function makeJpegFixture(extraBytes = 32): Buffer {
  const sig = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  return Buffer.concat([sig, Buffer.alloc(extraBytes, 0x11)]);
}

export function makeWebpFixture(extraBytes = 32): Buffer {
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(4 + extraBytes, 4);
  header.write("WEBP", 8, "ascii");
  return Buffer.concat([header, Buffer.alloc(extraBytes, 0x22)]);
}

export function makeMp4Fixture(bodySize = 512): Buffer {
  const header = Buffer.alloc(16);
  header.writeUInt32BE(16, 0);
  header.write("ftypisom", 4, "ascii");
  const body = Buffer.alloc(bodySize);
  for (let i = 0; i < bodySize; i++) {
    body[i] = i % 256;
  }
  return Buffer.concat([header, body]);
}

export function makeWebmFixture(extraBytes = 64): Buffer {
  const header = Buffer.from([
    0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d,
  ]);
  return Buffer.concat([header, Buffer.alloc(extraBytes, 0x33)]);
}

export function makePdfFixture(label = "Portfolio Document"): Buffer {
  return Buffer.from(`%PDF-1.7\n% ${label}\n1 0 obj <<>> endobj\n%%EOF\n`, "utf8");
}

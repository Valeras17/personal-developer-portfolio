export type ParsedByteRange =
  | { kind: "none" }
  | { kind: "valid"; start: number; end: number; contentLength: number }
  | { kind: "unsatisfiable" };

/**
 * Parses an HTTP `Range` header for a single byte range per RFC 9110.
 * Multiple comma-separated byte ranges are intentionally rejected as unsupported (`unsatisfiable`).
 */
export function parseSingleByteRange(
  rangeHeader: string | undefined,
  fileSize: number,
): ParsedByteRange {
  if (!rangeHeader || rangeHeader.trim().length === 0) {
    return { kind: "none" };
  }

  const trimmed = rangeHeader.trim();
  if (!trimmed.toLowerCase().startsWith("bytes=")) {
    return { kind: "unsatisfiable" };
  }

  const rangeSpec = trimmed.slice(6).trim();
  // Reject multiple ranges (multipart/byteranges not supported in MVP) or empty spec.
  if (!rangeSpec || rangeSpec.includes(",")) {
    return { kind: "unsatisfiable" };
  }

  if (fileSize <= 0) {
    return { kind: "unsatisfiable" };
  }

  const match = /^(\d*)-(\d*)$/.exec(rangeSpec);
  if (!match) {
    return { kind: "unsatisfiable" };
  }

  const [, startStr, endStr] = match;
  if (!startStr && !endStr) {
    return { kind: "unsatisfiable" };
  }

  let start: number;
  let end: number;

  if (!startStr && endStr) {
    // Suffix byte range: bytes=-<suffixLength>
    const suffixLength = Number.parseInt(endStr, 10);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return { kind: "unsatisfiable" };
    }
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  } else if (startStr && !endStr) {
    // Open-ended byte range: bytes=<start>-
    start = Number.parseInt(startStr, 10);
    if (!Number.isSafeInteger(start) || start < 0 || start >= fileSize) {
      return { kind: "unsatisfiable" };
    }
    end = fileSize - 1;
  } else {
    // Explicit start and end: bytes=<start>-<end>
    start = Number.parseInt(startStr!, 10);
    const requestedEnd = Number.parseInt(endStr!, 10);
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(requestedEnd) ||
      start < 0 ||
      start > requestedEnd ||
      start >= fileSize
    ) {
      return { kind: "unsatisfiable" };
    }
    end = Math.min(requestedEnd, fileSize - 1);
  }

  return {
    kind: "valid",
    start,
    end,
    contentLength: end - start + 1,
  };
}

/**
 * Evaluates RFC 9110 `If-Range` precondition against a strong ETag or HTTP-date `mtimeMs`.
 * Returns `true` if the Range request should be honored (`206`), or `false` to send the full file (`200`).
 */
export function isIfRangeSatisfied(
  ifRangeHeader: string | undefined,
  strongEtag: string,
  mtimeMs: number,
): boolean {
  if (!ifRangeHeader || ifRangeHeader.trim().length === 0) {
    return true;
  }

  const trimmed = ifRangeHeader.trim();

  // Entity-tag comparison (weak ETags W/"..." never satisfy If-Range per RFC 9110)
  if (trimmed.startsWith('W/"') || trimmed.startsWith('w/"')) {
    return false;
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed === strongEtag;
  }

  // HTTP-date comparison (1-second resolution per RFC 9110)
  const parsedDateMs = Date.parse(trimmed);
  if (Number.isNaN(parsedDateMs)) {
    return false;
  }
  const resourceSecondMs = Math.floor(mtimeMs / 1000) * 1000;
  return parsedDateMs >= resourceSecondMs;
}

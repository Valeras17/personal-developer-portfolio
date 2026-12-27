import type { FastifyRequest } from "fastify";
import { AuthError } from "./types.js";

export interface CsrfCheckResult {
  allowed: boolean;
  reason?: string;
}

const ALLOWED_FETCH_MODES = new Set(["cors", "same-origin"]);
const DUPLICATE_SENSITIVE_HEADERS = new Set([
  "origin",
  "referer",
  "sec-fetch-site",
  "sec-fetch-mode",
]);

/**
 * Extracts a strict canonical `scheme://host[:port]` origin from a URL string.
 * Rejects non-HTTP(S) schemes, `"null"`, embedded userinfo, malformed URLs,
 * and (for `Origin` headers) any path (including trailing `/`), query, or fragment.
 */
function parseStrictOrigin(rawUrl: string, requireExactOriginOnly: boolean): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.toLowerCase() === "null") {
    return null;
  }

  if (requireExactOriginOnly && trimmed.endsWith("/")) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  // Never allow embedded credentials in Origin or Referer URLs.
  if (parsed.username || parsed.password) {
    return null;
  }

  if (requireExactOriginOnly) {
    if (
      (parsed.pathname !== "/" && parsed.pathname !== "") ||
      parsed.search ||
      parsed.hash
    ) {
      return null;
    }
  }

  return parsed.origin;
}

/**
 * Detects duplicate occurrences of security-critical headers directly from Node's
 * `rawHeaders` array (since Node's `IncomingMessage.headers` joins or drops duplicates).
 */
function findDuplicateCsrfHeader(rawHeaders?: readonly string[]): string | null {
  if (!rawHeaders || rawHeaders.length === 0) {
    return null;
  }
  const seen = new Set<string>();
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const name = rawHeaders[i]?.toLowerCase();
    if (!name || !DUPLICATE_SENSITIVE_HEADERS.has(name)) {
      continue;
    }
    if (seen.has(name)) {
      return name;
    }
    seen.add(name);
  }
  return null;
}

function getSingleHeader(
  headers: FastifyRequest["headers"],
  name: string
): { present: boolean; value: string | null; multiple: boolean } {
  const raw = headers[name];
  if (raw === undefined) {
    return { present: false, value: null, multiple: false };
  }
  if (Array.isArray(raw)) {
    return { present: true, value: null, multiple: true };
  }
  return { present: true, value: raw, multiple: false };
}

/**
 * Validates same-origin CSRF defenses on cookie-authenticated endpoints (`/api/auth/refresh`,
 * `/api/auth/logout`) using Fetch Metadata (`Sec-Fetch-Site`, `Sec-Fetch-Mode`), `Origin`,
 * and `Referer` against the configured `PUBLIC_SITE_URL` origin.
 *
 * Fail-closed policy:
 * - Rejects duplicate `Origin`, `Referer`, `Sec-Fetch-Site`, or `Sec-Fetch-Mode` headers.
 * - Rejects any `Sec-Fetch-Site` other than `"same-origin"`.
 * - Rejects any `Sec-Fetch-Mode` outside the strict allowlist (`"cors"`, `"same-origin"`).
 * - Rejects malformed, `"null"`, credentialed, trailing-slash `Origin`, or cross-origin headers.
 * - Rejects requests missing BOTH `Origin` and `Referer`.
 * - When both `Origin` and `Referer` are present, BOTH must match `trustedOrigin`.
 */
export function evaluateCsrfOrigin(
  headers: FastifyRequest["headers"],
  trustedSiteUrl: string,
  rawHeaders?: readonly string[]
): CsrfCheckResult {
  const trustedOrigin = new URL(trustedSiteUrl).origin;

  const duplicateHeader = findDuplicateCsrfHeader(rawHeaders);
  if (duplicateHeader) {
    return { allowed: false, reason: `Duplicate ${duplicateHeader} header` };
  }

  const secFetchSite = getSingleHeader(headers, "sec-fetch-site");
  if (secFetchSite.multiple) {
    return { allowed: false, reason: "Duplicate Sec-Fetch-Site header" };
  }
  if (secFetchSite.present) {
    const normalizedSite = (secFetchSite.value ?? "").trim().toLowerCase();
    if (normalizedSite !== "same-origin") {
      return { allowed: false, reason: `Untrusted Sec-Fetch-Site: ${normalizedSite || "empty"}` };
    }
  }

  const secFetchMode = getSingleHeader(headers, "sec-fetch-mode");
  if (secFetchMode.multiple) {
    return { allowed: false, reason: "Duplicate Sec-Fetch-Mode header" };
  }
  if (secFetchMode.present) {
    const normalizedMode = (secFetchMode.value ?? "").trim().toLowerCase();
    if (!ALLOWED_FETCH_MODES.has(normalizedMode)) {
      return { allowed: false, reason: `Disallowed Sec-Fetch-Mode: ${normalizedMode || "empty"}` };
    }
  }

  const originHeader = getSingleHeader(headers, "origin");
  if (originHeader.multiple) {
    return { allowed: false, reason: "Duplicate Origin header" };
  }

  const refererHeader = getSingleHeader(headers, "referer");
  if (refererHeader.multiple) {
    return { allowed: false, reason: "Duplicate Referer header" };
  }

  if (!originHeader.present && !refererHeader.present) {
    return { allowed: false, reason: "Missing both Origin and Referer headers" };
  }

  if (originHeader.present) {
    const parsedOrigin = parseStrictOrigin(originHeader.value ?? "", true);
    if (!parsedOrigin || parsedOrigin !== trustedOrigin) {
      return { allowed: false, reason: "Untrusted or malformed Origin header" };
    }
  }

  if (refererHeader.present) {
    const parsedRefererOrigin = parseStrictOrigin(refererHeader.value ?? "", false);
    if (!parsedRefererOrigin || parsedRefererOrigin !== trustedOrigin) {
      return { allowed: false, reason: "Untrusted or malformed Referer header" };
    }
  }

  return { allowed: true };
}

/**
 * Throws a sanitized 403 AuthError when CSRF origin checks fail.
 */
export function assertTrustedOrigin(
  headers: FastifyRequest["headers"],
  trustedSiteUrl: string,
  rawHeaders?: readonly string[]
): void {
  const verdict = evaluateCsrfOrigin(headers, trustedSiteUrl, rawHeaders);
  if (!verdict.allowed) {
    throw new AuthError(403, "CSRF_REJECTED", "Cross-origin or untrusted request rejected");
  }
}

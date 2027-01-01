import fs from "node:fs";

const DEFAULT_PUBLIC_SITE_URL = "http://127.0.0.1:3000";

function parseHttpOrigin(raw: string | undefined): URL | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

/**
 * Resolves the canonical public origin without trusting incoming HTTP `Host` headers:
 * 1. Explicit `rawUrl` override (used in tests/helpers).
 * 2. Configured non-loopback `PUBLIC_SITE_URL` (custom domain / Named Tunnel always wins).
 * 3. Active Quick Tunnel URL read from `PUBLIC_SITE_URL_FILE` when `PUBLIC_SITE_URL` is unset or loopback.
 * 4. Loopback `PUBLIC_SITE_URL` or `http://127.0.0.1:3000`.
 */
export function getPublicSiteUrl(rawUrl?: string, runtimeUrlFile?: string): string {
  if (rawUrl !== undefined) {
    return parseHttpOrigin(rawUrl)?.origin ?? DEFAULT_PUBLIC_SITE_URL;
  }

  const envParsed = parseHttpOrigin(process.env.PUBLIC_SITE_URL);
  if (envParsed && !isLoopbackHostname(envParsed.hostname)) {
    return envParsed.origin;
  }

  const urlFilePath = (runtimeUrlFile ?? process.env.PUBLIC_SITE_URL_FILE)?.trim();
  if (urlFilePath) {
    try {
      const firstLine = fs.readFileSync(urlFilePath, "utf8").split(/\r?\n/, 1)[0];
      const runtimeParsed = parseHttpOrigin(firstLine);
      if (runtimeParsed) {
        return runtimeParsed.origin;
      }
    } catch {
      // Ignore missing or unreadable runtime URL file and fall back cleanly.
    }
  }

  return envParsed?.origin ?? DEFAULT_PUBLIC_SITE_URL;
}

export function getInternalApiUrl(
  rawUrl: string | undefined = process.env.INTERNAL_API_URL,
): string {
  return (rawUrl && rawUrl.trim()) || "http://127.0.0.1:4000";
}

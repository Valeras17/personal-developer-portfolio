const DEFAULT_PUBLIC_SITE_URL = "http://127.0.0.1:3000";

export function getPublicSiteUrl(rawUrl: string | undefined = process.env.PUBLIC_SITE_URL): string {
  if (!rawUrl || !rawUrl.trim()) {
    return DEFAULT_PUBLIC_SITE_URL;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_PUBLIC_SITE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_PUBLIC_SITE_URL;
  }
}

export function getInternalApiUrl(
  rawUrl: string | undefined = process.env.INTERNAL_API_URL,
): string {
  return (rawUrl && rawUrl.trim()) || "http://127.0.0.1:4000";
}

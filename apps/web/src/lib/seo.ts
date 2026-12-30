import type { Metadata } from "next";
import { getPublicSiteUrl } from "./site-config";

export const DEFAULT_SITE_NAME = "Personal Developer Portfolio";
export const DEFAULT_SITE_DESCRIPTION =
  "Full-Stack software engineer portfolio featuring production web applications, backend architecture, and interactive project demos.";
export const SITE_LOCALE = "en_US";
export const SITE_LANGUAGE = "en";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getCanonicalOrigin(overrideOrigin?: string): string {
  return getPublicSiteUrl(overrideOrigin);
}

export function buildCanonicalUrl(pathname: string, overrideOrigin?: string): string {
  const origin = getCanonicalOrigin(overrideOrigin);
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === "/") {
    return `${origin}/`;
  }
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const withoutTrailingSlash = normalizedPath.replace(/\/+$/, "");
  return `${origin}${withoutTrailingSlash || "/"}`;
}

export function buildPublicMediaUrl(
  mediaId: string | null | undefined,
  overrideOrigin?: string,
): string | null {
  if (!mediaId || !UUID_REGEX.test(mediaId.trim())) {
    return null;
  }
  const origin = getCanonicalOrigin(overrideOrigin);
  return `${origin}/media/${mediaId.trim()}`;
}

export interface SeoImageDescriptor {
  url: string;
  alt: string;
  type?: string;
}

export interface PageMetadataOptions {
  title: string;
  absoluteTitle?: boolean;
  description: string;
  pathname: string;
  siteName?: string;
  ogType?: "website" | "article" | "profile";
  publishedTime?: string | null;
  image?: SeoImageDescriptor | null;
  robots?: Metadata["robots"];
  overrideOrigin?: string;
}

export function buildPageMetadata(options: PageMetadataOptions): Metadata {
  const canonical = buildCanonicalUrl(options.pathname, options.overrideOrigin);
  const siteName = options.siteName?.trim() || DEFAULT_SITE_NAME;
  const ogTitle = options.absoluteTitle ? options.title : `${options.title} | ${siteName}`;
  const hasImage = Boolean(options.image?.url);

  const openGraphBase = {
    type: options.ogType ?? "website",
    locale: SITE_LOCALE,
    url: canonical,
    siteName,
    title: ogTitle,
    description: options.description,
    ...(hasImage && options.image
      ? {
          images: [
            {
              url: options.image.url,
              alt: options.image.alt,
              ...(options.image.type ? { type: options.image.type } : {}),
            },
          ],
        }
      : {}),
    ...(options.ogType === "article" && options.publishedTime
      ? { publishedTime: options.publishedTime }
      : {}),
  };

  return {
    title: options.absoluteTitle ? { absolute: options.title } : options.title,
    description: options.description,
    alternates: {
      canonical,
    },
    openGraph: openGraphBase,
    twitter: {
      card: hasImage ? "summary_large_image" : "summary",
      title: ogTitle,
      description: options.description,
      ...(hasImage && options.image ? { images: [options.image.url] } : {}),
    },
    ...(options.robots ? { robots: options.robots } : {}),
  };
}

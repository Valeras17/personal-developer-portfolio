import type {
  PublicAboutDto,
  PublicProfileDto,
  PublicProjectDetailDto,
  PublicProjectSummaryDto,
  SocialLinksInput,
} from "@portfolio/shared";
import {
  buildCanonicalUrl,
  buildPublicMediaUrl,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  getCanonicalOrigin,
  SITE_LANGUAGE,
} from "./seo";

export type JsonLdObject = Record<string, unknown>;

/**
 * Safely serializes JSON-LD for embedding inside a `<script type="application/ld+json">` tag.
 * Escapes `<`, `>`, `&`, and Unicode line/paragraph separators to prevent HTML/script breakout XSS
 * while keeping the payload 100% valid RFC 8259 JSON.
 */
export function serializeJsonLd(data: JsonLdObject): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function extractValidSocialUrls(links: SocialLinksInput | null | undefined): string[] {
  if (!links) return [];
  const urls: string[] = [];
  for (const candidate of [links.github, links.linkedin, links.x, links.website]) {
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        urls.push(parsed.toString());
      }
    } catch {
      // Ignore invalid URLs.
    }
  }
  return Array.from(new Set(urls));
}

export interface BreadcrumbItem {
  name: string;
  pathname: string;
}

export function buildBreadcrumbListNode(
  items: readonly BreadcrumbItem[],
  overrideOrigin?: string,
): JsonLdObject {
  const lastPath = items[items.length - 1]?.pathname ?? "/";
  return {
    "@type": "BreadcrumbList",
    "@id": `${buildCanonicalUrl(lastPath, overrideOrigin)}#breadcrumb`,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: buildCanonicalUrl(item.pathname, overrideOrigin),
    })),
  };
}

export function buildHomeJsonLd(
  profile: PublicProfileDto | null,
  overrideOrigin?: string,
): JsonLdObject {
  const origin = getCanonicalOrigin(overrideOrigin);
  const homeUrl = buildCanonicalUrl("/", origin);
  const websiteId = `${origin}/#website`;
  const personId = `${origin}/#person`;

  const websiteNode: JsonLdObject = {
    "@type": "WebSite",
    "@id": websiteId,
    url: homeUrl,
    name: profile?.seo?.siteName || profile?.fullName || DEFAULT_SITE_NAME,
    description: profile?.seo?.description || profile?.shortSummary || DEFAULT_SITE_DESCRIPTION,
    inLanguage: SITE_LANGUAGE,
  };

  const graph: JsonLdObject[] = [websiteNode];

  if (profile && profile.fullName.trim().length > 0) {
    websiteNode.author = { "@id": personId };

    const sameAs = extractValidSocialUrls(profile.socialLinks);
    const ogImageUrl = buildPublicMediaUrl(profile.seo?.ogImageMediaId, origin);

    const personNode: JsonLdObject = {
      "@type": "Person",
      "@id": personId,
      name: profile.fullName,
      url: homeUrl,
      ...(profile.headline ? { jobTitle: profile.headline } : {}),
      ...(profile.shortSummary ? { description: profile.shortSummary } : {}),
      ...(sameAs.length > 0 ? { sameAs } : {}),
      ...(ogImageUrl ? { image: ogImageUrl } : {}),
    };

    graph.push(personNode);
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export function buildProfilePageJsonLd(
  about: PublicAboutDto,
  overrideOrigin?: string,
): JsonLdObject {
  const origin = getCanonicalOrigin(overrideOrigin);
  const aboutUrl = buildCanonicalUrl("/about", origin);
  const websiteId = `${origin}/#website`;
  const personId = `${origin}/#person`;
  const sameAs = extractValidSocialUrls(about.socialLinks);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": `${aboutUrl}#webpage`,
        url: aboutUrl,
        name: `About ${about.fullName}`,
        description: about.shortSummary,
        inLanguage: SITE_LANGUAGE,
        isPartOf: { "@id": websiteId },
        mainEntity: {
          "@type": "Person",
          "@id": personId,
          name: about.fullName,
          url: buildCanonicalUrl("/", origin),
          ...(about.headline ? { jobTitle: about.headline } : {}),
          ...(about.shortSummary ? { description: about.shortSummary } : {}),
          ...(sameAs.length > 0 ? { sameAs } : {}),
        },
      },
      buildBreadcrumbListNode(
        [
          { name: "Home", pathname: "/" },
          { name: "About", pathname: "/about" },
        ],
        origin,
      ),
    ],
  };
}

export function buildProjectsCollectionJsonLd(
  projects: readonly PublicProjectSummaryDto[],
  overrideOrigin?: string,
): JsonLdObject {
  const origin = getCanonicalOrigin(overrideOrigin);
  const projectsUrl = buildCanonicalUrl("/projects", origin);
  const websiteId = `${origin}/#website`;

  const collectionNode: JsonLdObject = {
    "@type": "CollectionPage",
    "@id": `${projectsUrl}#webpage`,
    url: projectsUrl,
    name: "Projects",
    description:
      "Published software engineering projects with implementation notes, media demonstrations, and documentation.",
    inLanguage: SITE_LANGUAGE,
    isPartOf: { "@id": websiteId },
    ...(projects.length > 0
      ? {
          mainEntity: {
            "@type": "ItemList",
            itemListElement: projects.map((project, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: project.title,
              url: buildCanonicalUrl(`/projects/${project.slug}`, origin),
            })),
          },
        }
      : {}),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      collectionNode,
      buildBreadcrumbListNode(
        [
          { name: "Home", pathname: "/" },
          { name: "Projects", pathname: "/projects" },
        ],
        origin,
      ),
    ],
  };
}

export function buildProjectDetailJsonLd(
  project: PublicProjectDetailDto,
  ownerName?: string | null,
  overrideOrigin?: string,
): JsonLdObject {
  const origin = getCanonicalOrigin(overrideOrigin);
  const projectUrl = buildCanonicalUrl(`/projects/${project.slug}`, origin);
  const websiteId = `${origin}/#website`;
  const personId = `${origin}/#person`;

  const imageUrls = project.media
    .filter((asset) => asset.kind === "image")
    .map((asset) => buildPublicMediaUrl(asset.id, origin))
    .filter((url): url is string => url !== null);

  const projectNode: JsonLdObject = {
    "@type": project.repoUrl ? "SoftwareSourceCode" : "CreativeWork",
    "@id": `${projectUrl}#project`,
    url: projectUrl,
    name: project.title,
    description: project.summary,
    inLanguage: SITE_LANGUAGE,
    isPartOf: { "@id": websiteId },
    ...(project.publishedAt ? { datePublished: project.publishedAt } : {}),
    ...(project.repoUrl ? { codeRepository: project.repoUrl } : {}),
    ...(project.technologies.length > 0 ? { keywords: project.technologies.join(", ") } : {}),
    ...(imageUrls.length > 0 ? { image: imageUrls } : {}),
    ...(ownerName && ownerName.trim().length > 0
      ? {
          author: {
            "@type": "Person",
            "@id": personId,
            name: ownerName.trim(),
          },
        }
      : {}),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      projectNode,
      buildBreadcrumbListNode(
        [
          { name: "Home", pathname: "/" },
          { name: "Projects", pathname: "/projects" },
          { name: project.title, pathname: `/projects/${project.slug}` },
        ],
        origin,
      ),
    ],
  };
}

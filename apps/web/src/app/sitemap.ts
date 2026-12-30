import type { MetadataRoute } from "next";
import { projectSlugSchema } from "@portfolio/shared";
import { getPublicCvFileInfo, getPublicProfile, getPublicProjects } from "@/lib/public-api";
import { buildCanonicalUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const STATIC_PUBLIC_PATHS = ["/", "/about", "/skills", "/projects", "/contact"] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];
  const seenUrls = new Set<string>();

  const addEntry = (url: string, lastModified?: Date) => {
    if (seenUrls.has(url)) return;
    seenUrls.add(url);
    entries.push(lastModified ? { url, lastModified } : { url });
  };

  for (const pathname of STATIC_PUBLIC_PATHS) {
    addEntry(buildCanonicalUrl(pathname));
  }

  const [profileResult, projectsResult] = await Promise.all([
    getPublicProfile(),
    getPublicProjects(),
  ]);

  // Include /cv only when an active public CV exists and is deliverable (matches /cv indexability).
  const activeCvId =
    profileResult.ok &&
    profileResult.data.initialized &&
    profileResult.data.profile?.hasCv &&
    profileResult.data.profile.activeCvMediaId
      ? profileResult.data.profile.activeCvMediaId
      : null;

  if (activeCvId) {
    const cvInfoResult = await getPublicCvFileInfo(activeCvId);
    const isMissingOnDisk = cvInfoResult.ok === false && cvInfoResult.reason === "not_found";
    if (!isMissingOnDisk) {
      addEntry(buildCanonicalUrl("/cv"));
    }
  }

  if (projectsResult.ok) {
    for (const project of projectsResult.data.projects) {
      const parsedSlug = projectSlugSchema.safeParse(project.slug);
      if (!parsedSlug.success) continue;

      let lastModified: Date | undefined;
      if (project.publishedAt) {
        const parsedDate = new Date(project.publishedAt);
        if (!Number.isNaN(parsedDate.getTime())) {
          lastModified = parsedDate;
        }
      }

      addEntry(buildCanonicalUrl(`/projects/${parsedSlug.data}`), lastModified);
    }
  }

  return entries;
}

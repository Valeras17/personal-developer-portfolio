import type { Metadata } from "next";
import { Container } from "@/components/layout";
import { ProjectsFilterGallery } from "@/components/projects";
import { StateNotice } from "@/components/public";
import { JsonLdScript } from "@/components/seo";
import { buildProjectsCollectionJsonLd } from "@/lib/json-ld";
import { getCachedPublicProjects } from "@/lib/public-api";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

const PROJECTS_DESCRIPTION =
  "Published software engineering projects with architecture notes, screenshots, local demonstration videos, and documentation.";

export function generateMetadata(): Metadata {
  return buildPageMetadata({
    title: "Projects",
    description: PROJECTS_DESCRIPTION,
    pathname: "/projects",
  });
}

export interface ProjectsPageProps {
  searchParams?: Promise<{ technology?: string | string[] }>;
}

function extractAvailableTechnologies(
  projects: ReadonlyArray<{ technologies: readonly string[] }>,
): string[] {
  const uniqueMap = new Map<string, string>();
  for (const project of projects) {
    for (const rawTech of project.technologies) {
      const trimmed = rawTech.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, trimmed);
      }
    }
  }
  return Array.from(uniqueMap.values()).sort((a, b) => a.localeCompare(b));
}

export default async function ProjectsPage({ searchParams }: ProjectsPageProps) {
  const [projectsResult, resolvedParams] = await Promise.all([
    getCachedPublicProjects(),
    searchParams ?? Promise.resolve({} as { technology?: string | string[] }),
  ]);

  const rawTechnology = Array.isArray(resolvedParams.technology)
    ? resolvedParams.technology[0]
    : resolvedParams.technology;
  const requestedTechnology =
    typeof rawTechnology === "string" && rawTechnology.trim().length > 0
      ? rawTechnology.trim().slice(0, 60)
      : null;

  const projects = projectsResult.ok ? projectsResult.data.projects : [];
  const availableTechnologies = extractAvailableTechnologies(projects);

  const matchedTechnology = requestedTechnology
    ? (availableTechnologies.find(
        (tech) => tech.toLowerCase() === requestedTechnology.toLowerCase(),
      ) ?? null)
    : null;
  const invalidRequestedFilter = Boolean(requestedTechnology && !matchedTechnology);

  return (
    <Container as="section" className="page-section" aria-labelledby="projects-heading">
      {projectsResult.ok && <JsonLdScript data={buildProjectsCollectionJsonLd(projects)} />}
      <header className="page-header">
        <h1 id="projects-heading" className="page-title">
          Projects
        </h1>
        <p className="page-subtitle">
          Published engineering work with implementation notes, media demonstrations, and technical
          documentation.
        </p>
      </header>

      {!projectsResult.ok ? (
        <StateNotice
          variant="unavailable"
          title="Projects are temporarily unavailable"
          description="Unable to load published projects right now. Please try again shortly."
        />
      ) : projects.length === 0 ? (
        <StateNotice
          variant="empty"
          title="No published projects yet"
          description="Published portfolio projects will appear here once added."
        />
      ) : (
        <ProjectsFilterGallery
          projects={projects}
          availableTechnologies={availableTechnologies}
          initialTechnology={matchedTechnology}
          invalidRequestedFilter={invalidRequestedFilter}
        />
      )}
    </Container>
  );
}

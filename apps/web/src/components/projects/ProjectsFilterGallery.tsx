"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { PublicProjectSummaryDto } from "@portfolio/shared";
import { StateNotice } from "@/components/public";

export interface ProjectsFilterGalleryProps {
  projects: readonly PublicProjectSummaryDto[];
  availableTechnologies: readonly string[];
  initialTechnology: string | null;
  invalidRequestedFilter?: boolean;
}

export function ProjectsFilterGallery({
  projects,
  availableTechnologies,
  initialTechnology,
  invalidRequestedFilter = false,
}: ProjectsFilterGalleryProps) {
  const [selectedTechnology, setSelectedTechnology] = useState<string | null>(initialTechnology);
  const [showInvalidNotice, setShowInvalidNotice] = useState<boolean>(invalidRequestedFilter);

  const filteredProjects = useMemo(() => {
    if (!selectedTechnology) {
      return projects;
    }
    const target = selectedTechnology.toLowerCase();
    return projects.filter((project) =>
      project.technologies.some((tech) => tech.toLowerCase() === target),
    );
  }, [projects, selectedTechnology]);

  const handleSelect = (technology: string | null) => {
    setSelectedTechnology(technology);
    setShowInvalidNotice(false);
    if (typeof window !== "undefined" && typeof window.history?.replaceState === "function") {
      const nextUrl = technology
        ? `/projects?technology=${encodeURIComponent(technology)}`
        : "/projects";
      window.history.replaceState(null, "", nextUrl);
    }
  };

  return (
    <div className="projects-gallery-wrapper">
      {availableTechnologies.length > 0 && (
        <div className="filter-bar" role="group" aria-label="Filter projects by technology">
          <button
            type="button"
            className="filter-chip"
            aria-pressed={selectedTechnology === null && !showInvalidNotice}
            onClick={() => handleSelect(null)}
          >
            All ({projects.length})
          </button>
          {availableTechnologies.map((tech) => {
            const isSelected =
              selectedTechnology !== null &&
              selectedTechnology.toLowerCase() === tech.toLowerCase();
            return (
              <button
                key={tech}
                type="button"
                className="filter-chip"
                aria-pressed={isSelected}
                onClick={() => handleSelect(tech)}
              >
                {tech}
              </button>
            );
          })}
        </div>
      )}

      {showInvalidNotice && (
        <div className="filter-feedback">
          <StateNotice
            variant="empty"
            compact
            title="Unknown technology filter"
            description="The requested technology filter does not match any published project. Showing all published projects instead."
          />
        </div>
      )}

      <p className="projects-count" aria-live="polite">
        Showing {filteredProjects.length} of {projects.length}{" "}
        {projects.length === 1 ? "project" : "projects"}
        {selectedTechnology ? ` matching ${selectedTechnology}` : ""}.
      </p>

      {filteredProjects.length === 0 ? (
        <div className="filter-feedback">
          <StateNotice
            variant="empty"
            compact
            title="No matching projects"
            description="No published projects match the selected technology filter."
          />
          <div className="action-row">
            <button type="button" className="btn-secondary" onClick={() => handleSelect(null)}>
              Show all projects
            </button>
          </div>
        </div>
      ) : (
        <ul className="projects-grid">
          {filteredProjects.map((project, index) => {
            const primaryImage = project.media.find((asset) => asset.kind === "image");
            const isFirst = index === 0;
            return (
              <li key={project.id} className="project-card surface-sheet">
                <Link
                  href={`/projects/${project.slug}`}
                  className="project-card__media-link"
                  aria-label={`View project ${project.title}`}
                >
                  {primaryImage ? (
                    <img
                      src={`/media/${primaryImage.id}`}
                      alt={primaryImage.altText || project.title}
                      width={1280}
                      height={720}
                      loading={isFirst ? "eager" : "lazy"}
                      fetchPriority={isFirst ? "high" : undefined}
                      decoding="async"
                      className="project-card__image"
                    />
                  ) : (
                    <div className="project-card__fallback" aria-hidden="true">
                      <span className="project-card__fallback-title">{project.title}</span>
                    </div>
                  )}
                </Link>

                <div className="project-card__body">
                  <div className="project-card__heading-row">
                    <h2 className="project-card__title">
                      <Link href={`/projects/${project.slug}`} className="project-card__title-link">
                        {project.title}
                      </Link>
                    </h2>
                    {project.featured && <span className="project-card__featured">Featured</span>}
                  </div>

                  <p className="project-card__summary">{project.summary}</p>

                  {project.technologies.length > 0 && (
                    <p className="project-card__tech">{project.technologies.join(" · ")}</p>
                  )}

                  <div className="project-card__actions">
                    <Link href={`/projects/${project.slug}`} className="inline-action-link">
                      <span>View project</span>
                      <span aria-hidden="true">→</span>
                    </Link>

                    {project.liveUrl && (
                      <a
                        href={project.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-action-link"
                      >
                        <span>Live demo</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    )}

                    {project.repoUrl && (
                      <a
                        href={project.repoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-action-link"
                      >
                        <span>Repository</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

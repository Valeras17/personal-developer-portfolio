import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/layout";
import { ProjectImageGallery } from "@/components/projects";
import { StateNotice } from "@/components/public";
import { JsonLdScript } from "@/components/seo";
import { buildProjectDetailJsonLd } from "@/lib/json-ld";
import {
  formatFileSize,
  getCachedPublicProfile,
  getCachedPublicProjectBySlug,
} from "@/lib/public-api";
import { buildPageMetadata, buildPublicMediaUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export interface ProjectDetailPageProps {
  params: Promise<{ slug: string }>;
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function formatPublishedDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatDocumentType(mimeType: string): string {
  if (mimeType === "application/pdf") return "PDF document";
  const subtype = mimeType.split("/")[1];
  return subtype ? `${subtype.toUpperCase()} document` : "Document";
}

export async function generateMetadata({ params }: ProjectDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await getCachedPublicProjectBySlug(slug);

  if (!result.ok) {
    if (result.reason === "not_found") {
      return {
        title: "Project not found",
        description: "The requested project could not be found.",
        robots: { index: false, follow: false },
      };
    }
    return {
      title: "Project",
      description: "Project details are temporarily unavailable.",
    };
  }

  const { project } = result.data;
  const primaryImage = project.media.find((asset) => asset.kind === "image");
  const primaryImageUrl = primaryImage ? buildPublicMediaUrl(primaryImage.id) : null;

  return buildPageMetadata({
    title: project.title,
    description: project.summary,
    pathname: `/projects/${project.slug}`,
    ogType: "article",
    publishedTime: project.publishedAt,
    image:
      primaryImage && primaryImageUrl
        ? {
            url: primaryImageUrl,
            alt: primaryImage.altText || project.title,
            type: primaryImage.mimeType,
          }
        : null,
  });
}

export default async function ProjectDetailPage({ params }: ProjectDetailPageProps) {
  const { slug } = await params;
  const [result, profileResult] = await Promise.all([
    getCachedPublicProjectBySlug(slug),
    getCachedPublicProfile(),
  ]);

  if (!result.ok) {
    if (result.reason === "not_found") {
      notFound();
    }

    return (
      <Container
        as="section"
        className="page-section"
        aria-labelledby="project-unavailable-heading"
      >
        <div className="back-link-row">
          <Link href="/projects" className="inline-action-link">
            <span aria-hidden="true">←</span>
            <span>Back to projects</span>
          </Link>
        </div>
        <h1 id="project-unavailable-heading" className="page-title">
          Project
        </h1>
        <StateNotice
          variant="unavailable"
          title="Project details are temporarily unavailable"
          description="Unable to load this project right now. Please try again shortly."
        />
      </Container>
    );
  }

  const { project } = result.data;
  const ownerName =
    profileResult.ok && profileResult.data.initialized
      ? (profileResult.data.profile?.fullName ?? null)
      : null;
  const images = project.media.filter((asset) => asset.kind === "image");
  const videos = project.media.filter((asset) => asset.kind === "video");
  const documents = project.media.filter((asset) => asset.kind === "document");

  const publishedLabel = formatPublishedDate(project.publishedAt);
  const purposeParagraphs = splitParagraphs(project.purpose);
  const challengesParagraphs = splitParagraphs(project.challenges);
  const implementationParagraphs = splitParagraphs(project.implementation);

  return (
    <Container as="section" className="page-section project-detail" aria-labelledby="project-title">
      <JsonLdScript data={buildProjectDetailJsonLd(project, ownerName)} />
      <div className="back-link-row">
        <Link href="/projects" className="inline-action-link">
          <span aria-hidden="true">←</span>
          <span>Back to projects</span>
        </Link>
      </div>

      <header className="project-detail__header">
        <div className="project-detail__title-row">
          <h1 id="project-title" className="page-title">
            {project.title}
          </h1>
          {project.featured && <span className="project-card__featured">Featured</span>}
        </div>

        <p className="project-detail__summary">{project.summary}</p>

        {(publishedLabel || project.technologies.length > 0) && (
          <dl className="profile-meta" aria-label="Project metadata">
            {publishedLabel && (
              <div className="profile-meta__item">
                <dt>Published</dt>
                <dd>{publishedLabel}</dd>
              </div>
            )}
            {project.technologies.length > 0 && (
              <div className="profile-meta__item">
                <dt>Technologies</dt>
                <dd>{project.technologies.join(" · ")}</dd>
              </div>
            )}
          </dl>
        )}

        {(project.liveUrl || project.repoUrl) && (
          <div className="action-row">
            {project.liveUrl && (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
              >
                Open live demo
              </a>
            )}
            {project.repoUrl && (
              <a
                href={project.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
              >
                View source repository
              </a>
            )}
          </div>
        )}
      </header>

      {images.length > 0 && (
        <section className="project-detail__section" aria-labelledby="project-gallery-heading">
          <h2 id="project-gallery-heading">Screenshots</h2>
          <ProjectImageGallery projectTitle={project.title} images={images} />
        </section>
      )}

      {videos.length > 0 && (
        <section className="project-detail__section" aria-labelledby="project-video-heading">
          <h2 id="project-video-heading">
            {videos.length === 1 ? "Demonstration video" : "Demonstration videos"}
          </h2>
          <div className="project-videos">
            {videos.map((video, index) => {
              const videoLabel =
                video.altText ||
                video.caption ||
                `${project.title} demonstration video ${index + 1}`;
              const videoSizeLabel = formatFileSize(video.sizeBytes);
              const fallbackCaption = `Demonstration video${video.originalFilename ? ` — ${video.originalFilename}` : ""}${videoSizeLabel ? ` (${videoSizeLabel})` : ""}`;
              return (
                <figure key={video.id} className="project-video-card surface-sheet">
                  <video
                    controls
                    preload="metadata"
                    playsInline
                    className="project-video__player"
                    aria-label={videoLabel}
                  >
                    <source src={`/media/${video.id}`} type={video.mimeType} />
                    Your browser cannot play this video inline.{" "}
                    <a href={`/media/${video.id}?download=1`}>Download {video.originalFilename}</a>.
                  </video>
                  <figcaption className="project-video__caption">
                    <span>{video.caption || fallbackCaption}</span>
                    {video.caption && videoSizeLabel && (
                      <span className="project-video__meta">{videoSizeLabel}</span>
                    )}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      {(purposeParagraphs.length > 0 ||
        challengesParagraphs.length > 0 ||
        implementationParagraphs.length > 0) && (
        <div className="project-narrative">
          {purposeParagraphs.length > 0 && (
            <section className="project-detail__section" aria-labelledby="project-purpose-heading">
              <h2 id="project-purpose-heading">Purpose</h2>
              <div className="project-prose">
                {purposeParagraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </section>
          )}

          {challengesParagraphs.length > 0 && (
            <section
              className="project-detail__section"
              aria-labelledby="project-challenges-heading"
            >
              <h2 id="project-challenges-heading">Challenges</h2>
              <div className="project-prose">
                {challengesParagraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </section>
          )}

          {implementationParagraphs.length > 0 && (
            <section
              className="project-detail__section"
              aria-labelledby="project-implementation-heading"
            >
              <h2 id="project-implementation-heading">Implementation</h2>
              <div className="project-prose">
                {implementationParagraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {documents.length > 0 && (
        <section className="project-detail__section" aria-labelledby="project-documents-heading">
          <h2 id="project-documents-heading">Documents</h2>
          <ul className="document-list">
            {documents.map((doc) => {
              const title = doc.caption || doc.originalFilename || "Project document";
              const sizeLabel = formatFileSize(doc.sizeBytes);
              const typeLabel = formatDocumentType(doc.mimeType);
              return (
                <li key={doc.id} className="document-item surface-sheet">
                  <div className="document-item__info">
                    <p className="document-item__title">{title}</p>
                    <p className="document-item__meta">
                      {typeLabel}
                      {sizeLabel ? ` · ${sizeLabel}` : ""}
                    </p>
                  </div>
                  <div className="document-item__actions">
                    <a
                      href={`/media/${doc.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary"
                    >
                      Open
                    </a>
                    <a
                      href={`/media/${doc.id}?download=1`}
                      download={doc.originalFilename || undefined}
                      className="btn-primary"
                    >
                      Download
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Container>
  );
}

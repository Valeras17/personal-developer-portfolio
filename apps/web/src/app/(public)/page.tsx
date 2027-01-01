import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout";
import { SocialLinksList, StateNotice } from "@/components/public";
import { JsonLdScript } from "@/components/seo";
import { buildHomeJsonLd } from "@/lib/json-ld";
import {
  getCachedFeaturedProjects,
  getCachedPublicProfile,
  getCachedPublicSkills,
} from "@/lib/public-api";
import {
  buildPageMetadata,
  buildPublicMediaUrl,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const profileResult = await getCachedPublicProfile();
  const profile =
    profileResult.ok && profileResult.data.initialized ? profileResult.data.profile : null;

  const siteName = profile?.seo?.siteName || profile?.fullName || DEFAULT_SITE_NAME;
  const title =
    profile?.seo?.title ||
    (profile ? `${profile.fullName} — ${profile.headline}` : DEFAULT_SITE_NAME);
  const description =
    profile?.seo?.description || profile?.shortSummary || DEFAULT_SITE_DESCRIPTION;
  const ogImageUrl = buildPublicMediaUrl(profile?.seo?.ogImageMediaId);

  return buildPageMetadata({
    title,
    absoluteTitle: true,
    description,
    pathname: "/",
    siteName,
    ogType: "website",
    image: ogImageUrl ? { url: ogImageUrl, alt: siteName } : null,
  });
}

export default async function HomePage() {
  const [profileResult, featuredResult, skillsResult] = await Promise.all([
    getCachedPublicProfile(),
    getCachedFeaturedProjects(),
    getCachedPublicSkills(),
  ]);

  const profile =
    profileResult.ok && profileResult.data.initialized ? profileResult.data.profile : null;

  const hasSocialLinks = Boolean(
    profile?.socialLinks &&
    Object.values(profile.socialLinks).some((val) => typeof val === "string" && val.trim() !== ""),
  );

  return (
    <>
      <JsonLdScript data={buildHomeJsonLd(profile)} />
      <Container as="section" className="hero-section" aria-labelledby="home-heading">
        {!profileResult.ok ? (
          <>
            <h1 id="home-heading" className="hero-title">
              Personal Developer Portfolio
            </h1>
            <StateNotice
              variant="unavailable"
              title="Portfolio profile is temporarily unavailable"
              description="The portfolio service could not be reached right now. Please refresh shortly."
            />
          </>
        ) : !profile ? (
          <>
            <h1 id="home-heading" className="hero-title">
              Personal Developer Portfolio
            </h1>
            <StateNotice
              variant="empty"
              title="Profile not initialized yet"
              description="The portfolio owner has not published profile information yet."
            />
          </>
        ) : (
          <>
            <h1 id="home-heading" className="hero-title">
              {profile.fullName}
            </h1>
            <p className="hero-headline">{profile.headline}</p>
            <p className="hero-summary">{profile.shortSummary}</p>

            {(profile.location || profile.availabilityText) && (
              <dl className="profile-meta" aria-label="Availability and location">
                {profile.location && (
                  <div className="profile-meta__item">
                    <dt>Location</dt>
                    <dd>{profile.location}</dd>
                  </div>
                )}
                {profile.availabilityText && (
                  <div className="profile-meta__item">
                    <dt>Availability</dt>
                    <dd>{profile.availabilityText}</dd>
                  </div>
                )}
              </dl>
            )}

            <div className="action-row">
              <Link href="/projects" className="btn-primary">
                View projects
              </Link>
              <Link href="/about" className="btn-secondary">
                Read about
              </Link>
              <Link href="/skills" className="btn-secondary">
                Explore skills
              </Link>
              {profile.hasCv && profile.activeCvMediaId && (
                <Link href="/cv" className="btn-secondary">
                  View resume
                </Link>
              )}
            </div>
          </>
        )}
      </Container>

      <section className="section-divider" aria-labelledby="featured-projects-heading">
        <Container className="page-section">
          <div className="section-header">
            <h2 id="featured-projects-heading">Featured projects</h2>
            <Link href="/projects" className="inline-action-link">
              <span>View all projects</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          {!featuredResult.ok ? (
            <StateNotice
              variant="unavailable"
              compact
              title="Featured projects are temporarily unavailable"
              description="Project highlights could not be loaded at the moment."
            />
          ) : featuredResult.data.projects.length === 0 ? (
            <StateNotice
              variant="empty"
              compact
              title="No featured projects published"
              description="Published featured projects will appear here once added in the admin panel."
            />
          ) : (
            <ol className="featured-list">
              {featuredResult.data.projects.map((project, index) => {
                const primaryImage = project.media.find((asset) => asset.kind === "image");
                const isFirst = index === 0;
                return (
                  <li key={project.id} className="featured-item">
                    {primaryImage && (
                      <Link
                        href={`/projects/${project.slug}`}
                        className="featured-item__media"
                        aria-label={`View project ${project.title}`}
                      >
                        <img
                          src={`/media/${primaryImage.id}`}
                          alt={primaryImage.altText || project.title}
                          width={1280}
                          height={720}
                          loading={isFirst ? "eager" : "lazy"}
                          fetchPriority={isFirst ? "high" : undefined}
                          decoding="async"
                          className="featured-item__image"
                        />
                      </Link>
                    )}
                    <div className="featured-item__body">
                      <h3 className="featured-item__title">
                        <Link
                          href={`/projects/${project.slug}`}
                          className="project-card__title-link"
                        >
                          {project.title}
                        </Link>
                      </h3>
                      <p className="featured-item__summary">{project.summary}</p>
                      {project.technologies.length > 0 && (
                        <p className="featured-item__tech">{project.technologies.join(" · ")}</p>
                      )}
                      <div className="featured-item__links">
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
                            <span>Source repository</span>
                            <span aria-hidden="true">↗</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Container>
      </section>

      <section className="section-divider" aria-labelledby="skills-overview-heading">
        <Container className="page-section">
          <div className="section-header">
            <h2 id="skills-overview-heading">Technical skills</h2>
            <Link href="/skills" className="inline-action-link">
              <span>View all skills</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          {!skillsResult.ok ? (
            <StateNotice
              variant="unavailable"
              compact
              title="Skills overview is temporarily unavailable"
              description="Skills data could not be loaded right now."
            />
          ) : skillsResult.data.categories.length === 0 ? (
            <StateNotice
              variant="empty"
              compact
              title="No skills published yet"
              description="Technical skills will appear here once configured."
            />
          ) : (
            <div className="skills-overview-grid">
              {skillsResult.data.categories.map((group) => (
                <div key={group.category} className="skills-overview-group">
                  <h3 className="skills-overview-group__title">{group.category}</h3>
                  <ul className="skills-inline-list">
                    {group.skills.map((skill) => (
                      <li key={skill.id} className="skills-inline-list__item">
                        <span>{skill.name}</span>
                        {skill.proficiency && (
                          <span className="skills-inline-list__meta"> ({skill.proficiency})</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Container>
      </section>

      {profile && (profile.contactEmail || hasSocialLinks) && (
        <section className="section-divider" aria-labelledby="home-connect-heading">
          <Container className="page-section">
            <div className="connect-band">
              <div className="connect-band__intro">
                <h2 id="home-connect-heading">Connect</h2>
                {profile.contactEmail && (
                  <p className="connect-band__email">
                    Direct email:{" "}
                    <a href={`mailto:${profile.contactEmail}`}>{profile.contactEmail}</a>
                  </p>
                )}
              </div>
              <div className="connect-band__actions">
                <Link href="/contact" className="btn-primary">
                  Contact
                </Link>
                <SocialLinksList links={profile.socialLinks} />
              </div>
            </div>
          </Container>
        </section>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout";
import { SocialLinksList, StateNotice } from "@/components/public";
import { JsonLdScript } from "@/components/seo";
import { buildProfilePageJsonLd } from "@/lib/json-ld";
import { getCachedPublicAbout } from "@/lib/public-api";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

const FALLBACK_ABOUT_DESCRIPTION =
  "Background, engineering focus, availability, and downloadable resume.";

export async function generateMetadata(): Promise<Metadata> {
  const aboutResult = await getCachedPublicAbout();
  const about = aboutResult.ok && aboutResult.data.initialized ? aboutResult.data.about : null;

  return buildPageMetadata({
    title: "About",
    description: about?.shortSummary || FALLBACK_ABOUT_DESCRIPTION,
    pathname: "/about",
    siteName: about?.fullName || undefined,
    ogType: about ? "profile" : "website",
  });
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export default async function AboutPage() {
  const aboutResult = await getCachedPublicAbout();
  const about = aboutResult.ok && aboutResult.data.initialized ? aboutResult.data.about : null;

  const paragraphs = about?.aboutContent ? splitParagraphs(about.aboutContent) : [];
  const hasSocialLinks = Boolean(
    about?.socialLinks &&
    Object.values(about.socialLinks).some((val) => typeof val === "string" && val.trim() !== ""),
  );

  return (
    <Container as="section" className="page-section" aria-labelledby="about-heading">
      {about && <JsonLdScript data={buildProfilePageJsonLd(about)} />}
      {!aboutResult.ok ? (
        <>
          <h1 id="about-heading" className="page-title">
            About
          </h1>
          <StateNotice
            variant="unavailable"
            title="About information is temporarily unavailable"
            description="Unable to load profile biography at the moment. Please try again shortly."
          />
        </>
      ) : !about ? (
        <>
          <h1 id="about-heading" className="page-title">
            About
          </h1>
          <StateNotice
            variant="empty"
            title="About profile not published yet"
            description="Biography and developer background will appear here once published."
          />
        </>
      ) : (
        <>
          <header className="page-header">
            <h1 id="about-heading" className="page-title">
              About {about.fullName}
            </h1>
            <p className="page-subtitle">{about.headline}</p>
          </header>

          <div className="about-layout">
            <div className="about-prose">
              <p>{about.shortSummary}</p>
              {paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>

            <aside className="about-aside surface-sheet" aria-label="Developer details">
              <dl className="detail-list">
                {about.location && (
                  <div className="detail-list__row">
                    <dt>Location</dt>
                    <dd>{about.location}</dd>
                  </div>
                )}
                {about.availabilityText && (
                  <div className="detail-list__row">
                    <dt>Availability</dt>
                    <dd>{about.availabilityText}</dd>
                  </div>
                )}
                {about.contactEmail && (
                  <div className="detail-list__row">
                    <dt>Email</dt>
                    <dd>
                      <a href={`mailto:${about.contactEmail}`}>{about.contactEmail}</a>
                    </dd>
                  </div>
                )}
              </dl>

              {hasSocialLinks && (
                <div className="about-aside__block">
                  <h2 className="about-aside__heading">Links</h2>
                  <SocialLinksList links={about.socialLinks} ariaLabel="Developer external links" />
                </div>
              )}

              <div className="about-aside__actions">
                {about.hasCv && about.activeCvMediaId && (
                  <a href={`/media/${about.activeCvMediaId}?download=1`} className="btn-primary">
                    Download resume
                  </a>
                )}
                <Link href="/skills" className="btn-secondary">
                  View skills
                </Link>
              </div>
            </aside>
          </div>
        </>
      )}
    </Container>
  );
}

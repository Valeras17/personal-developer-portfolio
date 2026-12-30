import type { Metadata } from "next";
import Link from "next/link";
import { ContactForm } from "@/components/contact";
import { Container } from "@/components/layout";
import { SocialLinksList, StateNotice } from "@/components/public";
import { getCachedPublicProfile } from "@/lib/public-api";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return buildPageMetadata({
    title: "Contact",
    description: "Send a message directly or use the published contact channels.",
    pathname: "/contact",
  });
}

export default async function ContactPage() {
  const profileResult = await getCachedPublicProfile();
  const profile =
    profileResult.ok && profileResult.data.initialized ? profileResult.data.profile : null;

  const hasSocialLinks = Boolean(
    profile?.socialLinks &&
    Object.values(profile.socialLinks).some((val) => typeof val === "string" && val.trim() !== ""),
  );

  const hasDirectDetails = Boolean(
    profile &&
    (profile.contactEmail ||
      profile.location ||
      profile.availabilityText ||
      hasSocialLinks ||
      profile.hasCv),
  );

  return (
    <Container as="section" className="page-section" aria-labelledby="contact-heading">
      <header className="page-header">
        <h1 id="contact-heading" className="page-title">
          Contact
        </h1>
        <p className="page-subtitle">
          Use the form below to send a message directly. Messages are validated and stored securely.
        </p>
      </header>

      <div className="contact-layout">
        <div className="contact-info">
          {!profileResult.ok ? (
            <StateNotice
              variant="unavailable"
              compact
              title="Direct contact details are temporarily unavailable"
              description="You can still use the contact form to submit a message."
            />
          ) : hasDirectDetails && profile ? (
            <aside className="contact-details surface-sheet" aria-label="Direct contact details">
              <h2 className="contact-details__heading">Direct channels</h2>

              <dl className="detail-list">
                {profile.contactEmail && (
                  <div className="detail-list__row">
                    <dt>Email</dt>
                    <dd>
                      <a href={`mailto:${profile.contactEmail}`}>{profile.contactEmail}</a>
                    </dd>
                  </div>
                )}
                {profile.location && (
                  <div className="detail-list__row">
                    <dt>Location</dt>
                    <dd>{profile.location}</dd>
                  </div>
                )}
                {profile.availabilityText && (
                  <div className="detail-list__row">
                    <dt>Availability</dt>
                    <dd>{profile.availabilityText}</dd>
                  </div>
                )}
              </dl>

              {hasSocialLinks && (
                <div className="about-aside__block">
                  <h3 className="about-aside__heading">External links</h3>
                  <SocialLinksList links={profile.socialLinks} ariaLabel="Contact social links" />
                </div>
              )}

              {profile.hasCv && profile.activeCvMediaId && (
                <div className="about-aside__actions">
                  <Link href="/cv" className="btn-secondary">
                    View resume
                  </Link>
                </div>
              )}
            </aside>
          ) : (
            <StateNotice
              variant="empty"
              compact
              title="Direct channels not published yet"
              description="Use the message form to get in touch."
            />
          )}
        </div>

        <div className="contact-form-panel surface-sheet">
          <h2 className="contact-form-panel__heading">Send a message</h2>
          <ContactForm />
        </div>
      </div>
    </Container>
  );
}

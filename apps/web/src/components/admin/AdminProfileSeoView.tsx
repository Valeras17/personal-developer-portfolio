"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  updateSeoSchema,
  upsertProfileSchema,
  type AdminMediaAssetDto,
  type AdminProfileDto,
} from "@portfolio/shared";
import {
  fetchAdminMediaList,
  fetchAdminProfile,
  fetchAdminSeo,
  formatAdminErrorMessage,
  formatUtcDateTime,
  updateAdminSeo,
  upsertAdminProfile,
  type AdminSeoSettingsDto,
} from "@/lib/admin-content-api";
import { useAdminAuth } from "./AdminAuthContext";

interface ProfileFormState {
  fullName: string;
  headline: string;
  shortSummary: string;
  aboutContent: string;
  location: string;
  availabilityText: string;
  contactEmail: string;
  github: string;
  linkedin: string;
  x: string;
  website: string;
}

type ProfileFieldKey = keyof ProfileFormState;
type ProfileFieldErrors = Partial<Record<ProfileFieldKey, string>>;

interface SeoFormState {
  seoTitle: string;
  seoDescription: string;
  ogImageMediaId: string;
}

type SeoFieldKey = keyof SeoFormState;
type SeoFieldErrors = Partial<Record<SeoFieldKey, string>>;

const EMPTY_PROFILE_FORM: ProfileFormState = {
  fullName: "",
  headline: "",
  shortSummary: "",
  aboutContent: "",
  location: "",
  availabilityText: "",
  contactEmail: "",
  github: "",
  linkedin: "",
  x: "",
  website: "",
};

const EMPTY_SEO_FORM: SeoFormState = {
  seoTitle: "",
  seoDescription: "",
  ogImageMediaId: "",
};

function profileToFormState(profile: AdminProfileDto | null): ProfileFormState {
  if (!profile) {
    return { ...EMPTY_PROFILE_FORM };
  }
  return {
    fullName: profile.fullName,
    headline: profile.headline,
    shortSummary: profile.shortSummary,
    aboutContent: profile.aboutContent,
    location: profile.location,
    availabilityText: profile.availabilityText,
    contactEmail: profile.contactEmail,
    github: profile.socialLinks.github ?? "",
    linkedin: profile.socialLinks.linkedin ?? "",
    x: profile.socialLinks.x ?? "",
    website: profile.socialLinks.website ?? "",
  };
}

function seoToFormState(seo: AdminSeoSettingsDto | null): SeoFormState {
  if (!seo) {
    return { ...EMPTY_SEO_FORM };
  }
  return {
    seoTitle: seo.seoTitle,
    seoDescription: seo.seoDescription,
    ogImageMediaId: seo.ogImageMediaId ?? "",
  };
}

function mapZodIssuesToProfileErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {};
  for (const issue of issues) {
    const [first, second] = issue.path;
    if (first === "socialLinks" && typeof second === "string") {
      if (second === "github" || second === "linkedin" || second === "x" || second === "website") {
        if (!errors[second]) errors[second] = issue.message;
      }
      continue;
    }
    if (typeof first === "string" && first in EMPTY_PROFILE_FORM) {
      const key = first as ProfileFieldKey;
      if (!errors[key]) errors[key] = issue.message;
    }
  }
  return errors;
}

function mapServerFieldErrorsToProfile(
  raw: Record<string, string[]> | undefined,
): ProfileFieldErrors {
  if (!raw) return {};
  const errors: ProfileFieldErrors = {};
  for (const [key, messages] of Object.entries(raw)) {
    const firstMsg = messages[0];
    if (!firstMsg) continue;
    if (key in EMPTY_PROFILE_FORM) {
      errors[key as ProfileFieldKey] = firstMsg;
    }
  }
  return errors;
}

function mapZodIssuesToSeoErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): SeoFieldErrors {
  const errors: SeoFieldErrors = {};
  for (const issue of issues) {
    const first = issue.path[0];
    if (first === "seoTitle" || first === "seoDescription" || first === "ogImageMediaId") {
      if (!errors[first]) errors[first] = issue.message;
    }
  }
  return errors;
}

function mapServerFieldErrorsToSeo(raw: Record<string, string[]> | undefined): SeoFieldErrors {
  if (!raw) return {};
  const errors: SeoFieldErrors = {};
  for (const key of ["seoTitle", "seoDescription", "ogImageMediaId"] as const) {
    const msg = raw[key]?.[0];
    if (msg) errors[key] = msg;
  }
  return errors;
}

export function AdminProfileSeoView() {
  const { client } = useAdminAuth();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [initialized, setInitialized] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [canonicalBaseUrl, setCanonicalBaseUrl] = useState<string>("");
  const [imageAssets, setImageAssets] = useState<AdminMediaAssetDto[]>([]);
  const [mediaLoadNote, setMediaLoadNote] = useState<string | null>(null);

  const [profileForm, setProfileForm] = useState<ProfileFormState>(EMPTY_PROFILE_FORM);
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});
  const [profileBanner, setProfileBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const savingProfileRef = useRef(false);

  const [seoForm, setSeoForm] = useState<SeoFormState>(EMPTY_SEO_FORM);
  const [seoErrors, setSeoErrors] = useState<SeoFieldErrors>({});
  const [seoBanner, setSeoBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [isSavingSeo, setIsSavingSeo] = useState(false);
  const savingSeoRef = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setMediaLoadNote(null);

    const [profileRes, seoRes, mediaRes] = await Promise.all([
      fetchAdminProfile(client),
      fetchAdminSeo(client),
      fetchAdminMediaList(client, { kind: "image" }),
    ]);

    if (
      (!profileRes.ok && profileRes.error.status === 401) ||
      (!seoRes.ok && seoRes.error.status === 401) ||
      (!mediaRes.ok && mediaRes.error.status === 401)
    ) {
      setLoading(false);
      return;
    }

    if (!profileRes.ok) {
      setLoadError(
        formatAdminErrorMessage(
          profileRes.error,
          "Unable to load profile settings from the server.",
        ),
      );
      setLoading(false);
      return;
    }

    setInitialized(profileRes.data.initialized);
    setUpdatedAt(profileRes.data.profile?.updatedAt ?? null);
    setProfileForm(profileToFormState(profileRes.data.profile));

    if (seoRes.ok) {
      setCanonicalBaseUrl(seoRes.data.seo.canonicalBaseUrl);
      setSeoForm(seoToFormState(seoRes.data.seo));
    } else if (profileRes.data.profile) {
      setSeoForm({
        seoTitle: profileRes.data.profile.seoTitle,
        seoDescription: profileRes.data.profile.seoDescription,
        ogImageMediaId: profileRes.data.profile.ogImageMediaId ?? "",
      });
    }

    if (mediaRes.ok) {
      setImageAssets(mediaRes.data.media);
    } else {
      setImageAssets([]);
      setMediaLoadNote(
        "Uploaded image list could not be loaded right now; existing Open Graph image selection is preserved.",
      );
    }

    setLoading(false);
  }, [client]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateProfileField = (field: ProfileFieldKey, value: string) => {
    setProfileForm((prev) => ({ ...prev, [field]: value }));
    if (profileErrors[field]) {
      setProfileErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const updateSeoField = (field: SeoFieldKey, value: string) => {
    setSeoForm((prev) => ({ ...prev, [field]: value }));
    if (seoErrors[field]) {
      setSeoErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleProfileSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingProfileRef.current) {
      return;
    }

    setProfileBanner(null);

    const candidate = {
      fullName: profileForm.fullName,
      headline: profileForm.headline,
      shortSummary: profileForm.shortSummary,
      aboutContent: profileForm.aboutContent,
      location: profileForm.location,
      availabilityText: profileForm.availabilityText,
      contactEmail: profileForm.contactEmail,
      socialLinks: {
        github: profileForm.github.trim(),
        linkedin: profileForm.linkedin.trim(),
        x: profileForm.x.trim(),
        website: profileForm.website.trim(),
      },
    };

    const parsed = upsertProfileSchema.safeParse(candidate);
    if (!parsed.success) {
      const nextErrors = mapZodIssuesToProfileErrors(parsed.error.issues);
      setProfileErrors(nextErrors);
      setProfileBanner({
        kind: "error",
        text: "Please review the highlighted profile fields before saving.",
      });
      return;
    }

    savingProfileRef.current = true;
    setIsSavingProfile(true);
    setProfileErrors({});

    try {
      const result = await upsertAdminProfile(client, parsed.data);
      if (!result.ok) {
        if (result.error.status === 401) {
          return;
        }
        if (result.error.status === 400 && result.error.fieldErrors) {
          setProfileErrors(mapServerFieldErrorsToProfile(result.error.fieldErrors));
          setProfileBanner({
            kind: "error",
            text: "Please fix the validation errors reported by the server.",
          });
          return;
        }
        setProfileBanner({
          kind: "error",
          text: formatAdminErrorMessage(result.error, "Unable to save profile changes."),
        });
        return;
      }

      const saved = result.data.profile;
      setInitialized(true);
      setUpdatedAt(saved.updatedAt);
      setProfileForm(profileToFormState(saved));
      setSeoForm({
        seoTitle: saved.seoTitle,
        seoDescription: saved.seoDescription,
        ogImageMediaId: saved.ogImageMediaId ?? "",
      });
      setProfileBanner({
        kind: "success",
        text: "Profile saved. Public portfolio pages now reflect your changes.",
      });
    } finally {
      savingProfileRef.current = false;
      setIsSavingProfile(false);
    }
  };

  const handleSeoSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingSeoRef.current || !initialized) {
      return;
    }

    setSeoBanner(null);

    const candidate = {
      seoTitle: seoForm.seoTitle,
      seoDescription: seoForm.seoDescription,
      ogImageMediaId: seoForm.ogImageMediaId ? seoForm.ogImageMediaId : null,
    };

    const parsed = updateSeoSchema.safeParse(candidate);
    if (!parsed.success) {
      setSeoErrors(mapZodIssuesToSeoErrors(parsed.error.issues));
      setSeoBanner({
        kind: "error",
        text: "Please review the highlighted SEO fields before saving.",
      });
      return;
    }

    savingSeoRef.current = true;
    setIsSavingSeo(true);
    setSeoErrors({});

    try {
      const result = await updateAdminSeo(client, parsed.data);
      if (!result.ok) {
        if (result.error.status === 401) {
          return;
        }
        if (result.error.status === 400 && result.error.fieldErrors) {
          setSeoErrors(mapServerFieldErrorsToSeo(result.error.fieldErrors));
          setSeoBanner({
            kind: "error",
            text: "Please fix the SEO validation errors reported by the server.",
          });
          return;
        }
        setSeoBanner({
          kind: "error",
          text: formatAdminErrorMessage(result.error, "Unable to save SEO settings."),
        });
        return;
      }

      setCanonicalBaseUrl(result.data.seo.canonicalBaseUrl);
      setSeoForm(seoToFormState(result.data.seo));
      setSeoBanner({
        kind: "success",
        text: "Default SEO metadata saved.",
      });
    } finally {
      savingSeoRef.current = false;
      setIsSavingSeo(false);
    }
  };

  const hasCurrentOgInList =
    !seoForm.ogImageMediaId || imageAssets.some((asset) => asset.id === seoForm.ogImageMediaId);

  if (loading) {
    return (
      <div className="admin-page">
        <header className="admin-page__header">
          <h1 className="admin-page__title">Profile &amp; SEO</h1>
        </header>
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Loading profile settings…</p>
          <p className="admin-sheet__lead">
            Fetching your developer profile and default SEO configuration.
          </p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="admin-page">
        <header className="admin-page__header">
          <h1 className="admin-page__title">Profile &amp; SEO</h1>
        </header>
        <div className="form-banner form-banner--error admin-alert-row" role="alert">
          <p className="form-banner__text">Error: {loadError}</p>
          <button type="button" className="btn-secondary" onClick={() => void loadData()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <h1 className="admin-page__title">Profile &amp; SEO</h1>
        <p className="admin-page__subtitle">
          Manage your public developer identity, About biography, contact links, and default search
          metadata.
          {updatedAt ? ` Last updated ${formatUtcDateTime(updatedAt)} UTC.` : ""}
        </p>
      </header>

      {!initialized && (
        <div className="form-banner form-banner--info" role="status">
          <p className="form-banner__text">
            Your portfolio profile is not initialized yet. Complete and save the form below to
            publish your profile on the public website.
          </p>
        </div>
      )}

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-profile-form-heading">
        <div className="admin-sheet__header">
          <h2 id="admin-profile-form-heading" className="admin-sheet__title">
            Profile &amp; About details
          </h2>
          <p className="admin-sheet__lead">
            Required fields power the Home hero, About page, and public Contact page.
          </p>
        </div>

        <form
          className="contact-form"
          onSubmit={handleProfileSubmit}
          noValidate
          aria-busy={isSavingProfile}
        >
          {profileBanner && (
            <div
              className={`form-banner form-banner--${profileBanner.kind}`}
              role={profileBanner.kind === "error" ? "alert" : "status"}
              aria-live={profileBanner.kind === "error" ? "assertive" : "polite"}
            >
              <p className="form-banner__text">
                {profileBanner.kind === "error" ? "Error: " : ""}
                {profileBanner.text}
              </p>
            </div>
          )}

          <div className="admin-form-grid">
            <div className="form-field">
              <label htmlFor="profile-full-name" className="form-label">
                Full name <span aria-hidden="true">*</span>
              </label>
              <input
                id="profile-full-name"
                name="fullName"
                type="text"
                required
                maxLength={120}
                className="form-input"
                value={profileForm.fullName}
                onChange={(e) => updateProfileField("fullName", e.target.value)}
                aria-invalid={profileErrors.fullName ? "true" : "false"}
                aria-describedby={profileErrors.fullName ? "profile-full-name-error" : undefined}
                disabled={isSavingProfile}
              />
              {profileErrors.fullName && (
                <p id="profile-full-name-error" className="form-error" role="alert">
                  Error: {profileErrors.fullName}
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="profile-contact-email" className="form-label">
                Public contact email <span aria-hidden="true">*</span>
              </label>
              <input
                id="profile-contact-email"
                name="contactEmail"
                type="email"
                required
                maxLength={254}
                className="form-input"
                value={profileForm.contactEmail}
                onChange={(e) => updateProfileField("contactEmail", e.target.value)}
                aria-invalid={profileErrors.contactEmail ? "true" : "false"}
                aria-describedby={
                  profileErrors.contactEmail ? "profile-contact-email-error" : undefined
                }
                disabled={isSavingProfile}
              />
              {profileErrors.contactEmail && (
                <p id="profile-contact-email-error" className="form-error" role="alert">
                  Error: {profileErrors.contactEmail}
                </p>
              )}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="profile-headline" className="form-label">
              Professional headline <span aria-hidden="true">*</span>
            </label>
            <input
              id="profile-headline"
              name="headline"
              type="text"
              required
              maxLength={200}
              className="form-input"
              value={profileForm.headline}
              onChange={(e) => updateProfileField("headline", e.target.value)}
              aria-invalid={profileErrors.headline ? "true" : "false"}
              aria-describedby={profileErrors.headline ? "profile-headline-error" : undefined}
              disabled={isSavingProfile}
            />
            {profileErrors.headline && (
              <p id="profile-headline-error" className="form-error" role="alert">
                Error: {profileErrors.headline}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="profile-short-summary" className="form-label">
              Short summary <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="profile-short-summary"
              name="shortSummary"
              required
              rows={3}
              maxLength={2000}
              className="form-textarea admin-textarea--compact"
              value={profileForm.shortSummary}
              onChange={(e) => updateProfileField("shortSummary", e.target.value)}
              aria-invalid={profileErrors.shortSummary ? "true" : "false"}
              aria-describedby={
                profileErrors.shortSummary
                  ? "profile-short-summary-hint profile-short-summary-error"
                  : "profile-short-summary-hint"
              }
              disabled={isSavingProfile}
            />
            <p id="profile-short-summary-hint" className="form-hint">
              Concise introduction displayed in the Home hero and used as fallback SEO description.
            </p>
            {profileErrors.shortSummary && (
              <p id="profile-short-summary-error" className="form-error" role="alert">
                Error: {profileErrors.shortSummary}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="profile-about-content" className="form-label">
              About biography
            </label>
            <textarea
              id="profile-about-content"
              name="aboutContent"
              rows={7}
              maxLength={20000}
              className="form-textarea"
              value={profileForm.aboutContent}
              onChange={(e) => updateProfileField("aboutContent", e.target.value)}
              aria-invalid={profileErrors.aboutContent ? "true" : "false"}
              aria-describedby={
                profileErrors.aboutContent
                  ? "profile-about-hint profile-about-error"
                  : "profile-about-hint"
              }
              disabled={isSavingProfile}
            />
            <p id="profile-about-hint" className="form-hint">
              Optional full background shown on /about. Separate paragraphs with a blank line.
            </p>
            {profileErrors.aboutContent && (
              <p id="profile-about-error" className="form-error" role="alert">
                Error: {profileErrors.aboutContent}
              </p>
            )}
          </div>

          <div className="admin-form-grid">
            <div className="form-field">
              <label htmlFor="profile-location" className="form-label">
                Location
              </label>
              <input
                id="profile-location"
                name="location"
                type="text"
                maxLength={120}
                className="form-input"
                value={profileForm.location}
                onChange={(e) => updateProfileField("location", e.target.value)}
                aria-invalid={profileErrors.location ? "true" : "false"}
                aria-describedby={profileErrors.location ? "profile-location-error" : undefined}
                disabled={isSavingProfile}
              />
              {profileErrors.location && (
                <p id="profile-location-error" className="form-error" role="alert">
                  Error: {profileErrors.location}
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="profile-availability" className="form-label">
                Availability
              </label>
              <input
                id="profile-availability"
                name="availabilityText"
                type="text"
                maxLength={160}
                placeholder="Open to full-stack engineering roles"
                className="form-input"
                value={profileForm.availabilityText}
                onChange={(e) => updateProfileField("availabilityText", e.target.value)}
                aria-invalid={profileErrors.availabilityText ? "true" : "false"}
                aria-describedby={
                  profileErrors.availabilityText ? "profile-availability-error" : undefined
                }
                disabled={isSavingProfile}
              />
              {profileErrors.availabilityText && (
                <p id="profile-availability-error" className="form-error" role="alert">
                  Error: {profileErrors.availabilityText}
                </p>
              )}
            </div>
          </div>

          <fieldset className="admin-fieldset">
            <legend className="admin-fieldset__legend">Social &amp; external links</legend>
            <p className="form-hint">
              Optional. Provide full http:// or https:// URLs, or leave blank to omit a link.
            </p>

            <div className="admin-form-grid">
              <div className="form-field">
                <label htmlFor="profile-github" className="form-label">
                  GitHub URL
                </label>
                <input
                  id="profile-github"
                  name="github"
                  type="url"
                  maxLength={512}
                  placeholder="https://github.com/username"
                  className="form-input"
                  value={profileForm.github}
                  onChange={(e) => updateProfileField("github", e.target.value)}
                  aria-invalid={profileErrors.github ? "true" : "false"}
                  aria-describedby={profileErrors.github ? "profile-github-error" : undefined}
                  disabled={isSavingProfile}
                />
                {profileErrors.github && (
                  <p id="profile-github-error" className="form-error" role="alert">
                    Error: {profileErrors.github}
                  </p>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="profile-linkedin" className="form-label">
                  LinkedIn URL
                </label>
                <input
                  id="profile-linkedin"
                  name="linkedin"
                  type="url"
                  maxLength={512}
                  placeholder="https://linkedin.com/in/username"
                  className="form-input"
                  value={profileForm.linkedin}
                  onChange={(e) => updateProfileField("linkedin", e.target.value)}
                  aria-invalid={profileErrors.linkedin ? "true" : "false"}
                  aria-describedby={profileErrors.linkedin ? "profile-linkedin-error" : undefined}
                  disabled={isSavingProfile}
                />
                {profileErrors.linkedin && (
                  <p id="profile-linkedin-error" className="form-error" role="alert">
                    Error: {profileErrors.linkedin}
                  </p>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="profile-x" className="form-label">
                  X (Twitter) URL
                </label>
                <input
                  id="profile-x"
                  name="x"
                  type="url"
                  maxLength={512}
                  placeholder="https://x.com/username"
                  className="form-input"
                  value={profileForm.x}
                  onChange={(e) => updateProfileField("x", e.target.value)}
                  aria-invalid={profileErrors.x ? "true" : "false"}
                  aria-describedby={profileErrors.x ? "profile-x-error" : undefined}
                  disabled={isSavingProfile}
                />
                {profileErrors.x && (
                  <p id="profile-x-error" className="form-error" role="alert">
                    Error: {profileErrors.x}
                  </p>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="profile-website" className="form-label">
                  Personal website URL
                </label>
                <input
                  id="profile-website"
                  name="website"
                  type="url"
                  maxLength={512}
                  placeholder="https://example.dev"
                  className="form-input"
                  value={profileForm.website}
                  onChange={(e) => updateProfileField("website", e.target.value)}
                  aria-invalid={profileErrors.website ? "true" : "false"}
                  aria-describedby={profileErrors.website ? "profile-website-error" : undefined}
                  disabled={isSavingProfile}
                />
                {profileErrors.website && (
                  <p id="profile-website-error" className="form-error" role="alert">
                    Error: {profileErrors.website}
                  </p>
                )}
              </div>
            </div>
          </fieldset>

          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={isSavingProfile}>
              {isSavingProfile ? "Saving profile…" : "Save profile"}
            </button>
          </div>
        </form>
      </section>

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-seo-form-heading">
        <div className="admin-sheet__header">
          <h2 id="admin-seo-form-heading" className="admin-sheet__title">
            Default SEO metadata
          </h2>
          <p className="admin-sheet__lead">
            Optional overrides for default search engine titles, descriptions, and Open Graph social
            previews.
          </p>
        </div>

        <dl className="admin-readonly-row">
          <dt>Canonical site base URL (read-only)</dt>
          <dd>{canonicalBaseUrl || "Configured by server environment"}</dd>
          <dd className="form-hint">
            Controlled exclusively by the server PUBLIC_SITE_URL configuration so canonical URLs,
            sitemap.xml, and robots.txt stay consistent across deployments.
          </dd>
        </dl>

        {!initialized && (
          <p className="form-hint" role="status">
            Initialize and save your profile above before customizing SEO metadata.
          </p>
        )}

        <form
          className="contact-form"
          onSubmit={handleSeoSubmit}
          noValidate
          aria-busy={isSavingSeo}
        >
          {seoBanner && (
            <div
              className={`form-banner form-banner--${seoBanner.kind}`}
              role={seoBanner.kind === "error" ? "alert" : "status"}
              aria-live={seoBanner.kind === "error" ? "assertive" : "polite"}
            >
              <p className="form-banner__text">
                {seoBanner.kind === "error" ? "Error: " : ""}
                {seoBanner.text}
              </p>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="seo-title" className="form-label">
              Default SEO title
            </label>
            <input
              id="seo-title"
              name="seoTitle"
              type="text"
              maxLength={160}
              className="form-input"
              value={seoForm.seoTitle}
              onChange={(e) => updateSeoField("seoTitle", e.target.value)}
              aria-invalid={seoErrors.seoTitle ? "true" : "false"}
              aria-describedby={
                seoErrors.seoTitle ? "seo-title-hint seo-title-error" : "seo-title-hint"
              }
              disabled={!initialized || isSavingSeo}
            />
            <p id="seo-title-hint" className="form-hint">
              Optional (up to 160 characters, plain text). Leave blank to default to Full name —
              Headline.
            </p>
            {seoErrors.seoTitle && (
              <p id="seo-title-error" className="form-error" role="alert">
                Error: {seoErrors.seoTitle}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="seo-description" className="form-label">
              Default SEO description
            </label>
            <textarea
              id="seo-description"
              name="seoDescription"
              rows={3}
              maxLength={320}
              className="form-textarea admin-textarea--compact"
              value={seoForm.seoDescription}
              onChange={(e) => updateSeoField("seoDescription", e.target.value)}
              aria-invalid={seoErrors.seoDescription ? "true" : "false"}
              aria-describedby={
                seoErrors.seoDescription
                  ? "seo-description-hint seo-description-error"
                  : "seo-description-hint"
              }
              disabled={!initialized || isSavingSeo}
            />
            <p id="seo-description-hint" className="form-hint">
              Optional (up to 320 characters, plain text). Leave blank to use your Short summary.
            </p>
            {seoErrors.seoDescription && (
              <p id="seo-description-error" className="form-error" role="alert">
                Error: {seoErrors.seoDescription}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="seo-og-image" className="form-label">
              Open Graph preview image
            </label>
            <select
              id="seo-og-image"
              name="ogImageMediaId"
              className="form-input"
              value={seoForm.ogImageMediaId}
              onChange={(e) => updateSeoField("ogImageMediaId", e.target.value)}
              aria-invalid={seoErrors.ogImageMediaId ? "true" : "false"}
              aria-describedby={
                seoErrors.ogImageMediaId
                  ? "seo-og-image-hint seo-og-image-error"
                  : "seo-og-image-hint"
              }
              disabled={!initialized || isSavingSeo}
            >
              <option value="">None (no Open Graph image)</option>
              {!hasCurrentOgInList && seoForm.ogImageMediaId && (
                <option value={seoForm.ogImageMediaId}>
                  Currently assigned image ({seoForm.ogImageMediaId.slice(0, 8)}…)
                </option>
              )}
              {imageAssets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.originalFilename} ({asset.mimeType})
                </option>
              ))}
            </select>
            <p id="seo-og-image-hint" className="form-hint">
              {mediaLoadNote
                ? mediaLoadNote
                : imageAssets.length === 0
                  ? "Optional. Uploaded image assets will appear here once added in the Media Manager."
                  : "Optional. Choose an uploaded image asset stored on this server."}
            </p>
            {seoErrors.ogImageMediaId && (
              <p id="seo-og-image-error" className="form-error" role="alert">
                Error: {seoErrors.ogImageMediaId}
              </p>
            )}
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={!initialized || isSavingSeo}>
              {isSavingSeo ? "Saving SEO settings…" : "Save SEO settings"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

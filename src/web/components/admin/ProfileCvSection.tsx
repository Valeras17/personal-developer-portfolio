import { useEffect, useState, type SyntheticEvent } from "react";
import { AdminApiClient, formatBytes } from "./api-client.js";
import styles from "./AdminCms.module.css";
import type { CmsPermission, PrimaryCvDto, SiteProfileDto } from "./types.js";

interface ProfileCvSectionProps {
  api: AdminApiClient;
  permissions: ReadonlySet<CmsPermission>;
  siteProfile: SiteProfileDto | null;
  primaryCv: PrimaryCvDto | null;
  onRefresh: () => Promise<void>;
  onNotify: (kind: "success" | "error", text: string) => void;
  onPreviewMedia: (url: string, title: string, kind: "pdf") => Promise<void>;
}

export function ProfileCvSection({
  api,
  permissions,
  siteProfile,
  primaryCv,
  onRefresh,
  onNotify,
  onPreviewMedia,
}: ProfileCvSectionProps) {
  const canEditProfile = permissions.has("profile:write");
  const canEditCv = permissions.has("cv:write");
  const canDeleteCv = permissions.has("media:delete");

  const [siteTitle, setSiteTitle] = useState(siteProfile?.siteTitle ?? "");
  const [headline, setHeadline] = useState(siteProfile?.headline ?? "");
  const [intro, setIntro] = useState(siteProfile?.intro ?? "");
  const [aboutHeading, setAboutHeading] = useState(siteProfile?.aboutHeading ?? "");
  const [aboutBio, setAboutBio] = useState(siteProfile?.aboutBio ?? "");
  const [defaultSeoDescription, setDefaultSeoDescription] = useState(
    siteProfile?.defaultSeoDescription ?? ""
  );
  const [githubUrl, setGithubUrl] = useState(siteProfile?.githubUrl ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(siteProfile?.linkedinUrl ?? "");
  const [contactEmail, setContactEmail] = useState(siteProfile?.contactEmail ?? "");

  const [cvTitle, setCvTitle] = useState(primaryCv?.title ?? "Curriculum Vitae");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (siteProfile) {
      setSiteTitle(siteProfile.siteTitle);
      setHeadline(siteProfile.headline);
      setIntro(siteProfile.intro);
      setAboutHeading(siteProfile.aboutHeading);
      setAboutBio(siteProfile.aboutBio);
      setDefaultSeoDescription(siteProfile.defaultSeoDescription);
      setGithubUrl(siteProfile.githubUrl ?? "");
      setLinkedinUrl(siteProfile.linkedinUrl ?? "");
      setContactEmail(siteProfile.contactEmail ?? "");
    }
  }, [siteProfile]);

  useEffect(() => {
    if (primaryCv) {
      setCvTitle(primaryCv.title);
    }
  }, [primaryCv]);

  const handleSaveProfile = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEditProfile) return;
    setBusy(true);
    try {
      await api.requestJson("/api/admin/site-profile", {
        method: "PUT",
        body: {
          siteTitle,
          headline,
          intro,
          aboutHeading,
          aboutBio,
          defaultSeoDescription,
          githubUrl: githubUrl || null,
          linkedinUrl: linkedinUrl || null,
          contactEmail: contactEmail || null,
        },
      });
      await onRefresh();
      onNotify("success", "Saved site profile and default SEO settings.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to save site profile.");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadCv = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cvFile || !canEditCv) return;
    setBusy(true);
    try {
      const fd = new FormData();
      if (cvTitle.trim()) fd.append("title", cvTitle.trim());
      fd.append("file", cvFile);
      await api.uploadFormData("/api/admin/media/primary-cv", "PUT", fd);
      setCvFile(null);
      await onRefresh();
      onNotify("success", "Uploaded primary CV PDF.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Primary CV upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCv = async () => {
    if (!canDeleteCv || !primaryCv) return;
    setBusy(true);
    try {
      await api.requestJson("/api/admin/media/primary-cv", { method: "DELETE" });
      await onRefresh();
      onNotify("success", "Removed primary CV PDF.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete primary CV.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="profile-cv-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h1 id="profile-cv-heading" className={styles.sectionTitle}>
            Site profile &amp; primary CV
          </h1>
          <p className={styles.sectionHint}>
            Direct singleton content for Home, About bio, Contact links, default SEO, and the
            view-only PDF resume.
          </p>
        </div>
      </div>

      {!canEditProfile && !canEditCv && (
        <div className={`${styles.banner} ${styles.bannerInfo}`} role="status">
          <span>
            Read-only section: modifying site profile or replacing the primary CV requires OWNER or
            ADMIN permissions.
          </span>
        </div>
      )}

      <div className={styles.twoCol}>
        <div className={styles.panel}>
          <h2 className={styles.subHeading}>Site profile &amp; SEO defaults</h2>
          <form className={styles.form} onSubmit={handleSaveProfile}>
            <label className={styles.field}>
              <span className={styles.label}>Site title</span>
              <input
                className={styles.input}
                required
                disabled={!canEditProfile || busy}
                value={siteTitle}
                onChange={(e) => setSiteTitle(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Home headline</span>
              <input
                className={styles.input}
                required
                disabled={!canEditProfile || busy}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Home introduction</span>
              <textarea
                className={styles.textarea}
                required
                disabled={!canEditProfile || busy}
                rows={3}
                value={intro}
                onChange={(e) => setIntro(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>About heading</span>
              <input
                className={styles.input}
                required
                disabled={!canEditProfile || busy}
                value={aboutHeading}
                onChange={(e) => setAboutHeading(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>About biography</span>
              <textarea
                className={styles.textarea}
                required
                disabled={!canEditProfile || busy}
                rows={5}
                value={aboutBio}
                onChange={(e) => setAboutBio(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Default SEO meta description</span>
              <textarea
                className={styles.textarea}
                required
                disabled={!canEditProfile || busy}
                rows={2}
                value={defaultSeoDescription}
                onChange={(e) => setDefaultSeoDescription(e.target.value)}
              />
            </label>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>GitHub profile URL</span>
                <input
                  type="url"
                  className={styles.input}
                  disabled={!canEditProfile || busy}
                  placeholder="https://github.com/..."
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>LinkedIn profile URL</span>
                <input
                  type="url"
                  className={styles.input}
                  disabled={!canEditProfile || busy}
                  placeholder="https://linkedin.com/in/..."
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                />
              </label>
            </div>

            <label className={styles.field}>
              <span className={styles.label}>Public contact email</span>
              <input
                type="email"
                className={styles.input}
                disabled={!canEditProfile || busy}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </label>

            {canEditProfile && (
              <div className={styles.actionRow}>
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  Save site profile
                </button>
              </div>
            )}
          </form>
        </div>

        <div className={styles.panel}>
          <h2 className={styles.subHeading}>Primary CV (PDF, view-only)</h2>
          {primaryCv ? (
            <div className={styles.form}>
              <p className={styles.recordTitle}>{primaryCv.title}</p>
              <p className={styles.recordSub}>
                {primaryCv.originalFilename} · {formatBytes(primaryCv.sizeBytes)} · Updated{" "}
                {new Date(primaryCv.updatedAt).toLocaleString()}
              </p>
              <div className={styles.actionRow}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() =>
                    void onPreviewMedia("/api/admin/media/primary-cv", primaryCv.title, "pdf")
                  }
                >
                  Preview CV PDF
                </button>
                {canDeleteCv && (
                  <button
                    type="button"
                    className={styles.btnDanger}
                    disabled={busy}
                    onClick={() => void handleDeleteCv()}
                  >
                    Remove CV
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className={styles.emptyText}>
              No primary CV uploaded. The public CV page displays an empty state until a PDF is
              uploaded.
            </p>
          )}

          {canEditCv && (
            <div className={styles.dividerSection}>
              <h3 className={styles.subHeading}>
                {primaryCv ? "Replace primary CV" : "Upload primary CV"}
              </h3>
              <form className={styles.form} onSubmit={handleUploadCv}>
                <label className={styles.field}>
                  <span className={styles.label}>CV title</span>
                  <input
                    className={styles.input}
                    value={cvTitle}
                    onChange={(e) => setCvTitle(e.target.value)}
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.label}>PDF file</span>
                  <input
                    type="file"
                    className={styles.input}
                    accept="application/pdf,.pdf"
                    onChange={(e) => setCvFile(e.target.files?.[0] ?? null)}
                  />
                </label>

                <div className={styles.actionRow}>
                  <button
                    type="submit"
                    className={styles.btnPrimary}
                    disabled={busy || !cvFile}
                  >
                    {primaryCv ? "Replace PDF" : "Upload PDF"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

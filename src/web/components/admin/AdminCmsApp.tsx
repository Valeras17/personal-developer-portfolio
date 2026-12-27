import { useCallback, useEffect, useMemo, useState, type SyntheticEvent } from "react";
import { ThemeToggle } from "../ThemeToggle.js";
import { AdminApiClient, ApiClientError } from "./api-client.js";
import styles from "./AdminCms.module.css";
import { EducationSection, ExperienceSection } from "./ExperienceEducationSection.js";
import { InboxSection } from "./InboxSection.js";
import { ProfileCvSection } from "./ProfileCvSection.js";
import { ProjectsSection } from "./ProjectsSection.js";
import { TaxonomySection } from "./TaxonomySection.js";
import type {
  AdminUser,
  CmsOverviewCounts,
  CmsOverviewResponse,
  CmsPermission,
  ContactMessageDto,
  EducationDto,
  ExperienceDto,
  PrimaryCvDto,
  ProjectCategoryDto,
  ProjectDto,
  SiteProfileDto,
  SkillDto,
} from "./types.js";

type AdminSectionId =
  | "overview"
  | "projects"
  | "taxonomy"
  | "experience"
  | "education"
  | "profile"
  | "inbox";

interface PreviewState {
  title: string;
  kind: "image" | "video" | "pdf";
  objectUrl: string;
  revoke: () => void;
}

/**
 * Self-contained React 19 Admin CMS workspace mounted at `/admin`.
 * Keeps access JWTs strictly in memory, restores sessions via HttpOnly refresh cookies,
 * adapts UI controls to server-computed permissions (with backend routes authoritative),
 * and renders protected media previews via authenticated Blob URLs.
 */
export function AdminCmsApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [permissions, setPermissions] = useState<CmsPermission[]>([]);
  const [counts, setCounts] = useState<CmsOverviewCounts | null>(null);

  const [section, setSection] = useState<AdminSectionId>("overview");
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [categories, setCategories] = useState<ProjectCategoryDto[]>([]);
  const [skills, setSkills] = useState<SkillDto[]>([]);
  const [experience, setExperience] = useState<ExperienceDto[]>([]);
  const [education, setEducation] = useState<EducationDto[]>([]);
  const [siteProfile, setSiteProfile] = useState<SiteProfileDto | null>(null);
  const [primaryCv, setPrimaryCv] = useState<PrimaryCvDto | null>(null);
  const [messages, setMessages] = useState<ContactMessageDto[]>([]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [banner, setBanner] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(
    null
  );
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const handleSessionExpired = useCallback(() => {
    setUser(null);
    setPermissions([]);
    setCounts(null);
    setLoginError("Your session expired. Please sign in again.");
  }, []);

  const api = useMemo(() => new AdminApiClient(handleSessionExpired), [handleSessionExpired]);
  const permissionSet = useMemo(() => new Set<CmsPermission>(permissions), [permissions]);

  const loadWorkspaceData = useCallback(async () => {
    const [
      overviewRes,
      projectsRes,
      categoriesRes,
      skillsRes,
      experienceRes,
      educationRes,
      profileRes,
      cvRes,
      messagesRes,
    ] = await Promise.all([
      api.requestJson<CmsOverviewResponse>("/api/admin/overview"),
      api.requestJson<{ projects: ProjectDto[] }>("/api/admin/projects"),
      api.requestJson<{ categories: ProjectCategoryDto[] }>("/api/admin/project-categories"),
      api.requestJson<{ skills: SkillDto[] }>("/api/admin/skills"),
      api.requestJson<{ entries: ExperienceDto[] }>("/api/admin/experience"),
      api.requestJson<{ entries: EducationDto[] }>("/api/admin/education"),
      api.requestJson<{ siteProfile: SiteProfileDto | null }>("/api/admin/site-profile"),
      api.requestJson<{ primaryCv: PrimaryCvDto | null }>("/api/admin/primary-cv"),
      api.requestJson<{ messages: ContactMessageDto[] }>("/api/admin/messages"),
    ]);

    setUser(overviewRes.user);
    setPermissions(overviewRes.permissions);
    setCounts(overviewRes.counts);
    setProjects(projectsRes.projects);
    setCategories(categoriesRes.categories);
    setSkills(skillsRes.skills);
    setExperience(experienceRes.entries);
    setEducation(educationRes.entries);
    setSiteProfile(profileRes.siteProfile);
    setPrimaryCv(cvRes.primaryCv);
    setMessages(messagesRes.messages);
  }, [api]);

  // Attempt silent session restoration via HttpOnly refresh cookie on initial load.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const refreshedUser = await api.refresh();
        if (active && refreshedUser) {
          await loadWorkspaceData();
        }
      } catch {
        // Unauthenticated visitors land cleanly on the sign-in screen.
      } finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [api, loadWorkspaceData]);

  // Revoke any active media preview Blob URL on unmount.
  useEffect(() => {
    return () => {
      if (preview) preview.revoke();
    };
  }, [preview]);

  const closePreview = () => {
    if (preview) {
      preview.revoke();
      setPreview(null);
    }
  };

  const handlePreviewMedia = async (
    url: string,
    title: string,
    kind: "image" | "video" | "pdf"
  ) => {
    try {
      if (preview) preview.revoke();
      const loaded = await api.fetchProtectedMediaBlob(url);
      setPreview({
        title,
        kind,
        objectUrl: loaded.objectUrl,
        revoke: loaded.revoke,
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load media preview.",
      });
    }
  };

  const handleLogin = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError(null);
    setSigningIn(true);
    try {
      await api.login(email, password);
      setPassword("");
      await loadWorkspaceData();
    } catch (err) {
      setLoginError(
        err instanceof ApiClientError ? err.message : "Unable to sign in. Please check credentials."
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    closePreview();
    await api.logout();
    setUser(null);
    setPermissions([]);
    setCounts(null);
    setBanner(null);
    setLoginError(null);
  };

  const handleNotify = (kind: "success" | "error", text: string) => {
    setBanner({ kind, text });
  };

  if (!authReady) {
    return (
      <main className={styles.root}>
        <div className={styles.authShell}>
          <div className={styles.authPanel}>
            <h1 className={styles.brandTitle}>Portfolio Admin CMS</h1>
            <p className={styles.authLead}>Checking active session...</p>
          </div>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className={styles.root}>
        <div className={styles.authShell}>
          <section className={styles.authPanel} aria-labelledby="signin-heading">
            <div className={styles.authHeader}>
              <h1 id="signin-heading" className={styles.brandTitle}>
                Portfolio Admin CMS
              </h1>
              <ThemeToggle />
            </div>

            <p className={styles.authLead}>
              Sign in with your administrator credentials to manage portfolio content, media, and
              incoming messages.
            </p>

            {loginError && (
              <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
                <span>{loginError}</span>
              </div>
            )}

            <form className={styles.form} onSubmit={handleLogin}>
              <label className={styles.field}>
                <span className={styles.label}>Email address</span>
                <input
                  type="email"
                  autoComplete="username"
                  required
                  className={styles.input}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  className={styles.input}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>

              <div className={styles.actionRow}>
                <button type="submit" className={styles.btnPrimary} disabled={signingIn}>
                  {signingIn ? "Signing in..." : "Sign in"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>
    );
  }

  const navItems: Array<{ id: AdminSectionId; label: string; count?: number }> = [
    { id: "overview", label: "Overview" },
    { id: "projects", label: "Projects", count: counts?.projects.total ?? projects.length },
    {
      id: "taxonomy",
      label: "Categories & skills",
      count: (counts?.projectCategories ?? categories.length) + (counts?.skills ?? skills.length),
    },
    {
      id: "experience",
      label: "Experience",
      count: counts?.experienceEntries.total ?? experience.length,
    },
    {
      id: "education",
      label: "Education",
      count: counts?.educationEntries.total ?? education.length,
    },
    { id: "profile", label: "Site profile & CV" },
    {
      id: "inbox",
      label: "Contact inbox",
      count: counts?.contactMessages.newCount ?? 0,
    },
  ];

  return (
    <div className={styles.root}>
      <div className={styles.workspace}>
        <aside className={styles.sidebar} aria-label="Admin navigation">
          <div className={styles.sidebarHead}>
            <span className={styles.brandTitle}>Portfolio CMS</span>
            <span className={styles.userSummary}>
              {user.displayName} ({user.roles.join(", ")})
            </span>
          </div>

          <nav className={styles.navList}>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={section === item.id ? "page" : undefined}
                className={`${styles.navButton} ${
                  section === item.id ? styles.navButtonActive : ""
                }`}
                onClick={() => {
                  setSection(item.id);
                  setBanner(null);
                }}
              >
                <span>{item.label}</span>
                {item.count !== undefined && <span className={styles.navCount}>{item.count}</span>}
              </button>
            ))}
          </nav>

          <div className={styles.sidebarFooter}>
            <ThemeToggle />
            <button type="button" className={styles.btnSecondary} onClick={() => void handleLogout()}>
              Sign out
            </button>
          </div>
        </aside>

        <main className={styles.main}>
          {banner && (
            <div
              className={`${styles.banner} ${
                banner.kind === "error"
                  ? styles.bannerError
                  : banner.kind === "success"
                    ? styles.bannerSuccess
                    : styles.bannerInfo
              }`}
              role={banner.kind === "error" ? "alert" : "status"}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setBanner(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {section === "overview" && (
            <section aria-labelledby="overview-heading">
              <div className={styles.sectionHeader}>
                <div>
                  <h1 id="overview-heading" className={styles.sectionTitle}>
                    Workspace overview
                  </h1>
                  <p className={styles.sectionHint}>
                    Current content inventory across all six public portfolio sections.
                  </p>
                </div>
              </div>

              {!permissionSet.has("cms:write") && (
                <div className={`${styles.banner} ${styles.bannerInfo}`} role="status">
                  <span>Read-only session: your role permits viewing content and previews only.</span>
                </div>
              )}

              {counts && (
                <div className={styles.metricsGrid}>
                  <div className={styles.metricBlock}>
                    <p className={styles.metricLabel}>Projects</p>
                    <p className={styles.metricValue}>{counts.projects.total}</p>
                    <p className={styles.metricMeta}>
                      {counts.projects.published} published · {counts.projects.draft} draft
                    </p>
                  </div>

                  <div className={styles.metricBlock}>
                    <p className={styles.metricLabel}>Categories &amp; skills</p>
                    <p className={styles.metricValue}>
                      {counts.projectCategories + counts.skills}
                    </p>
                    <p className={styles.metricMeta}>
                      {counts.projectCategories} categories · {counts.skills} skills
                    </p>
                  </div>

                  <div className={styles.metricBlock}>
                    <p className={styles.metricLabel}>Experience</p>
                    <p className={styles.metricValue}>{counts.experienceEntries.total}</p>
                    <p className={styles.metricMeta}>
                      {counts.experienceEntries.published} published · {counts.experienceEntries.draft}{" "}
                      draft
                    </p>
                  </div>

                  <div className={styles.metricBlock}>
                    <p className={styles.metricLabel}>Education</p>
                    <p className={styles.metricValue}>{counts.educationEntries.total}</p>
                    <p className={styles.metricMeta}>
                      {counts.educationEntries.published} published · {counts.educationEntries.draft}{" "}
                      draft
                    </p>
                  </div>

                  <div className={styles.metricBlock}>
                    <p className={styles.metricLabel}>Contact inbox</p>
                    <p className={styles.metricValue}>{counts.contactMessages.total}</p>
                    <p className={styles.metricMeta}>{counts.contactMessages.newCount} new</p>
                  </div>

                  <div className={styles.metricBlock}>
                    <p className={styles.metricLabel}>Singletons</p>
                    <p className={styles.metricValue}>
                      {(counts.hasPrimaryCv ? 1 : 0) + (counts.hasSiteProfile ? 1 : 0)}/2
                    </p>
                    <p className={styles.metricMeta}>
                      CV: {counts.hasPrimaryCv ? "Uploaded" : "Empty"} · Profile:{" "}
                      {counts.hasSiteProfile ? "Saved" : "Not set"}
                    </p>
                  </div>
                </div>
              )}
            </section>
          )}

          {section === "projects" && (
            <ProjectsSection
              api={api}
              permissions={permissionSet}
              projects={projects}
              categories={categories}
              skills={skills}
              onRefresh={loadWorkspaceData}
              onNotify={handleNotify}
              onPreviewMedia={handlePreviewMedia}
            />
          )}

          {section === "taxonomy" && (
            <TaxonomySection
              api={api}
              permissions={permissionSet}
              categories={categories}
              skills={skills}
              onRefresh={loadWorkspaceData}
              onNotify={handleNotify}
            />
          )}

          {section === "experience" && (
            <ExperienceSection
              api={api}
              permissions={permissionSet}
              entries={experience}
              onRefresh={loadWorkspaceData}
              onNotify={handleNotify}
            />
          )}

          {section === "education" && (
            <EducationSection
              api={api}
              permissions={permissionSet}
              entries={education}
              onRefresh={loadWorkspaceData}
              onNotify={handleNotify}
              onPreviewMedia={handlePreviewMedia}
            />
          )}

          {section === "profile" && (
            <ProfileCvSection
              api={api}
              permissions={permissionSet}
              siteProfile={siteProfile}
              primaryCv={primaryCv}
              onRefresh={loadWorkspaceData}
              onNotify={handleNotify}
              onPreviewMedia={handlePreviewMedia}
            />
          )}

          {section === "inbox" && (
            <InboxSection
              api={api}
              permissions={permissionSet}
              messages={messages}
              onRefresh={loadWorkspaceData}
              onNotify={handleNotify}
            />
          )}
        </main>
      </div>

      {preview && (
        <div
          className={styles.previewBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${preview.title}`}
        >
          <div className={styles.previewDialog}>
            <div className={styles.previewHeader}>
              <h2 className={styles.subHeading} style={{ margin: 0 }}>
                {preview.title}
              </h2>
              <button type="button" className={styles.btnSecondary} onClick={closePreview}>
                Close preview
              </button>
            </div>

            {preview.kind === "image" && (
              <img src={preview.objectUrl} alt={preview.title} className={styles.previewMedia} />
            )}
            {preview.kind === "video" && (
              <video
                src={preview.objectUrl}
                controls
                controlsList="nodownload"
                className={styles.previewMedia}
              />
            )}
            {preview.kind === "pdf" && (
              <iframe
                src={preview.objectUrl}
                title={preview.title}
                className={styles.previewPdfFrame}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

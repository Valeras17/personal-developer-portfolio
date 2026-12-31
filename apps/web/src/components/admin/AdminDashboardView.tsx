"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { AdminProfileDto } from "@portfolio/shared";
import {
  fetchAdminContactSummary,
  fetchAdminProfile,
  fetchAdminProjectsSummary,
  fetchAdminSkills,
  formatUtcDateTime,
} from "@/lib/admin-content-api";
import { ADMIN_NAV_ITEMS } from "@/lib/admin-navigation";
import { useAdminAuth } from "./AdminAuthContext";

interface DashboardSnapshot {
  profile:
    { status: "ok"; initialized: boolean; data: AdminProfileDto | null } | { status: "error" };
  projects:
    | { status: "ok"; total: number; published: number; drafts: number; featured: number }
    | { status: "error" };
  skills: { status: "ok"; total: number; categories: number } | { status: "error" };
  contact: { status: "ok"; total: number; unread: number } | { status: "error" };
}

function getProfileCompleteness(profile: AdminProfileDto | null): {
  label: string;
  detail: string;
} {
  if (!profile) {
    return {
      label: "Not initialized",
      detail: "Create your developer profile to populate Home, About, and Contact pages.",
    };
  }

  const missingOptional: string[] = [];
  if (!profile.aboutContent.trim()) missingOptional.push("about narrative");
  if (!profile.location.trim()) missingOptional.push("location");
  if (!profile.availabilityText.trim()) missingOptional.push("availability");
  if (!profile.seoTitle.trim() && !profile.seoDescription.trim()) {
    missingOptional.push("custom SEO metadata");
  }

  if (missingOptional.length === 0) {
    return {
      label: "Configured",
      detail: `${profile.fullName} — updated ${formatUtcDateTime(profile.updatedAt)} UTC.`,
    };
  }

  return {
    label: "Initialized",
    detail: `${profile.fullName}. Optional fields still blank: ${missingOptional.join(", ")}.`,
  };
}

export function AdminDashboardView() {
  const { client, session } = useAdminAuth();
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loadErrorCount, setLoadErrorCount] = useState(0);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const [profileRes, projectsRes, skillsRes, contactRes] = await Promise.all([
      fetchAdminProfile(client),
      fetchAdminProjectsSummary(client),
      fetchAdminSkills(client),
      fetchAdminContactSummary(client),
    ]);

    // If any call returned 401, AdminAuthProvider handles redirecting to /admin/login.
    if (
      (!profileRes.ok && profileRes.error.status === 401) ||
      (!projectsRes.ok && projectsRes.error.status === 401) ||
      (!skillsRes.ok && skillsRes.error.status === 401) ||
      (!contactRes.ok && contactRes.error.status === 401)
    ) {
      setLoading(false);
      return;
    }

    let errors = 0;

    const profile: DashboardSnapshot["profile"] = profileRes.ok
      ? { status: "ok", initialized: profileRes.data.initialized, data: profileRes.data.profile }
      : ((errors += 1), { status: "error" });

    const projects: DashboardSnapshot["projects"] = projectsRes.ok
      ? {
          status: "ok",
          total: projectsRes.data.projects.length,
          published: projectsRes.data.projects.filter((p) => p.status === "published").length,
          drafts: projectsRes.data.projects.filter((p) => p.status === "draft").length,
          featured: projectsRes.data.projects.filter((p) => p.featured).length,
        }
      : ((errors += 1), { status: "error" });

    const skills: DashboardSnapshot["skills"] = skillsRes.ok
      ? {
          status: "ok",
          total: skillsRes.data.skills.length,
          categories: skillsRes.data.categories.length,
        }
      : ((errors += 1), { status: "error" });

    const contact: DashboardSnapshot["contact"] = contactRes.ok
      ? {
          status: "ok",
          total: contactRes.data.pagination.total,
          unread: contactRes.data.unreadCount,
        }
      : ((errors += 1), { status: "error" });

    setSnapshot({ profile, projects, skills, contact });
    setLoadErrorCount(errors);
    setLoading(false);
  }, [client]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const implementedSections = ADMIN_NAV_ITEMS.filter(
    (item) => item.implemented && item.id !== "overview",
  );
  const upcomingSections = ADMIN_NAV_ITEMS.filter((item) => !item.implemented);

  const profileStatus =
    snapshot?.profile.status === "ok" ? getProfileCompleteness(snapshot.profile.data) : null;

  return (
    <div className="admin-page">
      <header className="admin-page__header admin-page__header--row">
        <div className="admin-page__header-copy">
          <h1 className="admin-page__title">
            {session ? `Welcome back, ${session.owner.username}` : "Workspace overview"}
          </h1>
          <p className="admin-page__subtitle">
            Live portfolio status from the database. Manage your public identity, SEO defaults,
            skills, and downloadable resume.
          </p>
        </div>

        <button
          type="button"
          className="btn-secondary"
          onClick={() => void loadDashboard()}
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh status"}
        </button>
      </header>

      {loading && !snapshot && (
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Loading portfolio overview…</p>
          <p className="admin-sheet__lead">
            Fetching profile, projects, skills, and inbox summary from the server.
          </p>
        </div>
      )}

      {!loading && loadErrorCount === 4 && (
        <div className="form-banner form-banner--error admin-alert-row" role="alert">
          <p className="form-banner__text">
            Error: Unable to load portfolio status from the API right now.
          </p>
          <button type="button" className="btn-secondary" onClick={() => void loadDashboard()}>
            Retry
          </button>
        </div>
      )}

      {!loading && loadErrorCount > 0 && loadErrorCount < 4 && (
        <div className="form-banner form-banner--info admin-alert-row" role="status">
          <p className="form-banner__text">
            Some overview sections could not be loaded. Available data is shown below.
          </p>
          <button type="button" className="btn-secondary" onClick={() => void loadDashboard()}>
            Retry
          </button>
        </div>
      )}

      {snapshot && (
        <>
          {snapshot.profile.status === "ok" && !snapshot.profile.initialized && (
            <section
              className="state-notice state-notice--unavailable"
              aria-labelledby="admin-onboarding-heading"
            >
              <h2 id="admin-onboarding-heading" className="state-notice__title">
                Portfolio profile not initialized yet
              </h2>
              <p className="state-notice__description">
                Set up your full name, headline, summary, and contact email first so public pages
                and resume uploads are enabled.
              </p>
              <div className="action-row">
                <Link href="/admin/profile" className="btn-primary">
                  Initialize profile
                </Link>
              </div>
            </section>
          )}

          <section aria-labelledby="admin-status-heading" className="admin-metrics-section">
            <h2 id="admin-status-heading" className="admin-section-heading">
              Portfolio status
            </h2>

            <div className="admin-metrics-grid">
              <article className="surface-sheet admin-metric-card">
                <h3 className="admin-metric-card__label">Profile &amp; SEO</h3>
                {snapshot.profile.status === "ok" && profileStatus ? (
                  <>
                    <p className="admin-metric-card__value">{profileStatus.label}</p>
                    <p className="admin-metric-card__meta">{profileStatus.detail}</p>
                    <Link href="/admin/profile" className="inline-action-link">
                      {snapshot.profile.initialized ? "Edit profile & SEO" : "Initialize profile"}
                    </Link>
                  </>
                ) : (
                  <p className="admin-metric-card__meta">Unavailable right now.</p>
                )}
              </article>

              <article className="surface-sheet admin-metric-card">
                <h3 className="admin-metric-card__label">CV / Resume</h3>
                {snapshot.profile.status === "ok" ? (
                  <>
                    <p className="admin-metric-card__value">
                      {snapshot.profile.data?.activeCvMediaId ? "Published" : "Not uploaded"}
                    </p>
                    <p className="admin-metric-card__meta">
                      {snapshot.profile.data?.activeCvMediaId
                        ? "Active PDF resume is available on /cv."
                        : "Upload a PDF resume to enable public downloads on /cv."}
                    </p>
                    <Link href="/admin/cv" className="inline-action-link">
                      Manage CV / Resume
                    </Link>
                  </>
                ) : (
                  <p className="admin-metric-card__meta">Unavailable right now.</p>
                )}
              </article>

              <article className="surface-sheet admin-metric-card">
                <h3 className="admin-metric-card__label">Skills</h3>
                {snapshot.skills.status === "ok" ? (
                  <>
                    <p className="admin-metric-card__value">{snapshot.skills.total}</p>
                    <p className="admin-metric-card__meta">
                      {snapshot.skills.total === 0
                        ? "No skills added yet."
                        : `Across ${snapshot.skills.categories} ${snapshot.skills.categories === 1 ? "category" : "categories"}.`}
                    </p>
                    <Link href="/admin/skills" className="inline-action-link">
                      Manage skills
                    </Link>
                  </>
                ) : (
                  <p className="admin-metric-card__meta">Unavailable right now.</p>
                )}
              </article>

              <article className="surface-sheet admin-metric-card">
                <h3 className="admin-metric-card__label">Projects</h3>
                {snapshot.projects.status === "ok" ? (
                  <>
                    <p className="admin-metric-card__value">
                      {snapshot.projects.published} published
                    </p>
                    <p className="admin-metric-card__meta">
                      {snapshot.projects.total === 0
                        ? "No projects created yet."
                        : `${snapshot.projects.drafts} draft · ${snapshot.projects.featured} featured (${snapshot.projects.total} total).`}
                    </p>
                    <Link href="/admin/projects" className="inline-action-link">
                      Manage projects
                    </Link>
                  </>
                ) : (
                  <p className="admin-metric-card__meta">Unavailable right now.</p>
                )}
              </article>

              <article className="surface-sheet admin-metric-card">
                <h3 className="admin-metric-card__label">Contact inbox</h3>
                {snapshot.contact.status === "ok" ? (
                  <>
                    <p className="admin-metric-card__value">{snapshot.contact.unread} unread</p>
                    <p className="admin-metric-card__meta">
                      {snapshot.contact.total === 0
                        ? "No visitor messages received yet."
                        : `${snapshot.contact.total} total inquiry ${snapshot.contact.total === 1 ? "submission" : "submissions"}.`}
                    </p>
                    <Link href="/admin/messages" className="inline-action-link">
                      Open inbox
                    </Link>
                  </>
                ) : (
                  <p className="admin-metric-card__meta">Unavailable right now.</p>
                )}
              </article>
            </div>
          </section>
        </>
      )}

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-quick-nav-heading">
        <h2 id="admin-quick-nav-heading" className="admin-sheet__title">
          Available management sections
        </h2>
        <ul className="admin-section-list">
          {implementedSections.map((item) => (
            <li key={item.id} className="admin-section-list__item">
              <div className="admin-section-list__body">
                <Link href={item.href} className="admin-section-list__link">
                  {item.label}
                </Link>
                <span className="admin-section-list__desc">{item.description}</span>
              </div>
              <Link href={item.href} className="btn-secondary admin-row-action">
                Open
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {upcomingSections.length > 0 && (
        <section className="surface-sheet admin-sheet" aria-labelledby="admin-upcoming-heading">
          <h2 id="admin-upcoming-heading" className="admin-sheet__title">
            Upcoming sections
          </h2>
          <ul className="admin-section-list">
            {upcomingSections.map((item) => (
              <li key={item.id} className="admin-section-list__item">
                <div className="admin-section-list__body">
                  <span className="admin-section-list__name">{item.label}</span>
                  <span className="admin-section-list__desc">{item.description}</span>
                </div>
                <span className="admin-section-list__status">Planned</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {session && (
        <section className="surface-sheet admin-sheet" aria-labelledby="admin-session-heading">
          <h2 id="admin-session-heading" className="admin-sheet__title">
            Active session
          </h2>
          <dl className="admin-kv-grid">
            <div className="admin-kv-item">
              <dt>Owner username</dt>
              <dd>{session.owner.username}</dd>
            </div>
            <div className="admin-kv-item">
              <dt>Owner email</dt>
              <dd>{session.owner.email}</dd>
            </div>
            <div className="admin-kv-item">
              <dt>Two-factor authentication</dt>
              <dd>Verified</dd>
            </div>
            <div className="admin-kv-item">
              <dt>Session expires (UTC)</dt>
              <dd>{formatUtcDateTime(session.session.expiresAt)}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}

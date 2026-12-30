import type { Metadata } from "next";
import { requireServerAdminSession } from "@/lib/admin-auth-server";
import { ADMIN_NAV_ITEMS } from "@/lib/admin-navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Workspace overview",
  robots: {
    index: false,
    follow: false,
  },
};

function formatSessionExpiry(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return parsed.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

export default async function AdminOverviewPage() {
  // Re-verify session at the page level (defense-in-depth alongside layout protection).
  const session = await requireServerAdminSession();
  const upcomingSections = ADMIN_NAV_ITEMS.filter((item) => !item.implemented);

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <h1 className="admin-page__title">Workspace overview</h1>
        <p className="admin-page__subtitle">
          Your owner session is verified. Use the workspace navigation as administrative sections
          become available.
        </p>
      </header>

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
            <dd>{formatSessionExpiry(session.session.expiresAt)}</dd>
          </div>
        </dl>
      </section>

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-sections-heading">
        <h2 id="admin-sections-heading" className="admin-sheet__title">
          Workspace sections
        </h2>
        <p className="admin-sheet__lead">
          Content, media, inbox, and cloud database demo views will connect to this protected
          workspace in subsequent tasks.
        </p>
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
    </div>
  );
}

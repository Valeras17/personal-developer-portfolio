"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { AuthMeResponse } from "@portfolio/shared";
import type { AdminApiClient } from "@/lib/admin-api-client";
import { ADMIN_NAV_ITEMS, isAdminNavItemActive } from "@/lib/admin-navigation";
import { AdminAuthProvider, useAdminAuth } from "./AdminAuthContext";

const ADMIN_NAV_ID = "admin-workspace-nav";

interface AdminWorkspaceChromeProps {
  children: ReactNode;
}

function AdminWorkspaceChrome({ children }: AdminWorkspaceChromeProps) {
  const pathname = usePathname();
  const { status, session, isLoggingOut, logoutError, clearLogoutError, logout } = useAdminAuth();

  const [navOpen, setNavOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const closeNav = useCallback(() => {
    setNavOpen(false);
  }, []);

  useEffect(() => {
    closeNav();
  }, [pathname, closeNav]);

  useEffect(() => {
    if (!navOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNavOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navOpen]);

  // Never render protected layout chrome or children before session authentication is confirmed.
  if (status === "loading") {
    return (
      <main id="main-content" tabIndex={-1} className="admin-guard-screen">
        <div className="surface-sheet admin-guard-card" role="status" aria-live="polite">
          <p className="admin-guard-card__title">Verifying admin session…</p>
          <p className="admin-guard-card__description">
            Checking your authenticated workspace session with the server.
          </p>
        </div>
      </main>
    );
  }

  if (status !== "authenticated" || !session) {
    return (
      <main id="main-content" tabIndex={-1} className="admin-guard-screen">
        <div className="surface-sheet admin-guard-card" role="status" aria-live="polite">
          <p className="admin-guard-card__title">Redirecting to sign in…</p>
          <p className="admin-guard-card__description">
            An active administrator session is required to view this workspace.
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-header__inner">
          <div className="admin-header__left">
            <button
              ref={toggleRef}
              type="button"
              className="admin-nav-toggle"
              aria-expanded={navOpen}
              aria-controls={ADMIN_NAV_ID}
              aria-label={navOpen ? "Close workspace navigation" : "Open workspace navigation"}
              onClick={() => setNavOpen((prev) => !prev)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                {navOpen ? (
                  <path
                    d="M5 5l10 10M15 5L5 15"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                ) : (
                  <path
                    d="M3 5.5h14M3 10h14M3 14.5h14"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                )}
              </svg>
              <span>Menu</span>
            </button>

            <Link href="/admin" className="admin-brand">
              <svg
                className="site-brand__mark"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <rect
                  x="2.5"
                  y="2.5"
                  width="19"
                  height="19"
                  rx="2.5"
                  stroke="currentColor"
                  strokeWidth="1.75"
                />
                <path
                  d="M7.5 16.5V7.5H12.5C14.1569 7.5 15.5 8.84315 15.5 10.5C15.5 12.1569 14.1569 13.5 12.5 13.5H7.5"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="16.5" cy="16.5" r="1.5" fill="currentColor" />
              </svg>
              <span>Portfolio Admin</span>
            </Link>
          </div>

          <div className="admin-header__actions">
            <span className="admin-user-pill" title={session.owner.email}>
              <span className="admin-user-pill__label">Signed in as</span>{" "}
              <strong className="admin-user-pill__name">{session.owner.username}</strong>
            </span>

            <Link href="/" className="btn-secondary admin-header__link">
              View site
            </Link>

            <button
              type="button"
              className="btn-secondary admin-signout-btn"
              onClick={() => void logout()}
              disabled={isLoggingOut}
              aria-busy={isLoggingOut}
            >
              {isLoggingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </header>

      <div className="admin-body">
        <aside className="admin-sidebar" data-open={navOpen ? "true" : "false"}>
          <nav id={ADMIN_NAV_ID} className="admin-nav" aria-label="Admin workspace">
            <ul className="admin-nav__list">
              {ADMIN_NAV_ITEMS.map((item) => {
                if (!item.implemented) {
                  return (
                    <li key={item.id}>
                      <span
                        className="admin-nav__item admin-nav__item--disabled"
                        aria-disabled="true"
                      >
                        <span>{item.label}</span>
                        <span className="admin-nav__badge">Soon</span>
                      </span>
                    </li>
                  );
                }

                const active = isAdminNavItemActive(pathname, item.href);
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="admin-nav__item"
                      aria-current={active ? "page" : undefined}
                      onClick={closeNav}
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="admin-sidebar__footer">
            <Link href="/" className="admin-sidebar__site-link" onClick={closeNav}>
              View public site
            </Link>
          </div>
        </aside>

        <main id="main-content" tabIndex={-1} className="admin-main">
          <div className="admin-main__inner">
            {logoutError && (
              <div
                className="form-banner form-banner--error admin-alert-row"
                role="alert"
                aria-live="assertive"
              >
                <p className="form-banner__text">Error: {logoutError}</p>
                <button
                  type="button"
                  className="btn-secondary admin-alert-dismiss"
                  onClick={clearLogoutError}
                >
                  Dismiss
                </button>
              </div>
            )}

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export interface AdminWorkspaceShellProps {
  initialSession?: AuthMeResponse | null;
  client?: AdminApiClient;
  children: ReactNode;
}

export function AdminWorkspaceShell({
  initialSession,
  client,
  children,
}: AdminWorkspaceShellProps) {
  return (
    <AdminAuthProvider initialSession={initialSession} client={client}>
      <AdminWorkspaceChrome>{children}</AdminWorkspaceChrome>
    </AdminAuthProvider>
  );
}

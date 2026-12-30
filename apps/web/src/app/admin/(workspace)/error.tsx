"use client";

import Link from "next/link";

interface AdminErrorBoundaryProps {
  reset: () => void;
}

export default function AdminWorkspaceError({ reset }: AdminErrorBoundaryProps) {
  return (
    <main id="main-content" tabIndex={-1} className="admin-guard-screen">
      <div className="surface-sheet admin-guard-card" role="alert">
        <h1 className="admin-guard-card__title">Workspace temporarily unavailable</h1>
        <p className="admin-guard-card__description">
          An unexpected error occurred while loading the administration workspace. Try again or sign
          in again.
        </p>
        <div className="action-row">
          <button type="button" className="btn-primary" onClick={reset}>
            Try again
          </button>
          <Link href="/admin/login" className="btn-secondary">
            Go to sign in
          </Link>
        </div>
      </div>
    </main>
  );
}

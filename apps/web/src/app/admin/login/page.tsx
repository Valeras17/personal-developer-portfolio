import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin";
import { getCachedServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Authenticate to access the portfolio administration workspace.",
  robots: {
    index: false,
    follow: false,
  },
};

interface AdminLoginPageProps {
  searchParams?: Promise<{ reason?: string | string[] }>;
}

function resolveInitialNotice(reason: string | string[] | undefined): string | null {
  const value = Array.isArray(reason) ? reason[0] : reason;
  if (value === "session_expired") {
    return "Your session has expired. Please sign in again.";
  }
  return null;
}

export default async function AdminLoginPage({ searchParams }: AdminLoginPageProps) {
  const sessionResult = await getCachedServerAdminSession();
  if (sessionResult.status === "authenticated") {
    redirect("/admin");
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const initialNotice = resolveInitialNotice(resolvedParams?.reason);

  return (
    <main id="main-content" tabIndex={-1} className="admin-auth-page">
      <div className="admin-auth-container">
        <div className="admin-auth-back">
          <Link href="/" className="inline-action-link">
            ← Back to public portfolio
          </Link>
        </div>

        <section className="surface-sheet admin-auth-card" aria-labelledby="admin-login-heading">
          <header className="admin-auth-card__header">
            <h1 id="admin-login-heading" className="admin-auth-card__title">
              Administrator sign in
            </h1>
            <p className="admin-auth-card__subtitle">
              Sign in with your owner credentials and complete two-factor verification.
            </p>
          </header>

          <AdminLoginForm initialNotice={initialNotice} checkExistingSession={false} />
        </section>
      </div>
    </main>
  );
}

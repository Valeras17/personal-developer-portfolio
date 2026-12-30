import type { Metadata } from "next";
import { AdminDashboardView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminOverviewPage() {
  // Re-verify session at the page level (defense-in-depth alongside layout protection).
  await requireServerAdminSession();

  return <AdminDashboardView />;
}

import type { Metadata } from "next";
import { AdminProjectsView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Projects",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminProjectsPage() {
  await requireServerAdminSession();

  return <AdminProjectsView />;
}

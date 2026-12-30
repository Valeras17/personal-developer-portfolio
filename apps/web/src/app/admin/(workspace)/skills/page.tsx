import type { Metadata } from "next";
import { AdminSkillsView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Skills",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminSkillsPage() {
  await requireServerAdminSession();

  return <AdminSkillsView />;
}

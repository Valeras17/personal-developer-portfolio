import type { Metadata } from "next";
import { AdminProfileSeoView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile & SEO",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminProfilePage() {
  await requireServerAdminSession();

  return <AdminProfileSeoView />;
}

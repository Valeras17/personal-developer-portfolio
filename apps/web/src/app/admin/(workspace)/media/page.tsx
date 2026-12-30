import type { Metadata } from "next";
import { AdminMediaView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Media Manager",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminMediaPage() {
  await requireServerAdminSession();

  return <AdminMediaView />;
}

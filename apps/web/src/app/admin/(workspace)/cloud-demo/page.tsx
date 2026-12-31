import type { Metadata } from "next";
import { AdminCloudDemoView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cloud Demo",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminCloudDemoPage() {
  await requireServerAdminSession();

  return <AdminCloudDemoView />;
}

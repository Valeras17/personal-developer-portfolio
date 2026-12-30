import type { Metadata } from "next";
import { AdminCvView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "CV / Resume",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminCvPage() {
  await requireServerAdminSession();

  return <AdminCvView />;
}

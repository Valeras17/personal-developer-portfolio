import type { Metadata } from "next";
import { AdminMessagesView } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Messages",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminMessagesPage() {
  await requireServerAdminSession();

  return <AdminMessagesView />;
}

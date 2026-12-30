import type { ReactNode } from "react";
import { AdminWorkspaceShell } from "@/components/admin";
import { requireServerAdminSession } from "@/lib/admin-auth-server";

export const dynamic = "force-dynamic";

export default async function AdminWorkspaceLayout({ children }: { children: ReactNode }) {
  const session = await requireServerAdminSession();

  return <AdminWorkspaceShell initialSession={session}>{children}</AdminWorkspaceShell>;
}

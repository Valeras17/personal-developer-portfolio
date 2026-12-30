import type { ReactNode } from "react";
import { SiteShell } from "@/components/layout";
import { getCachedPublicProfile } from "@/lib/public-api";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const profileResult = await getCachedPublicProfile();
  const profile =
    profileResult.ok && profileResult.data.initialized ? profileResult.data.profile : null;

  return (
    <SiteShell
      siteTitle={profile?.fullName || undefined}
      shortDescription={profile?.headline || undefined}
    >
      {children}
    </SiteShell>
  );
}

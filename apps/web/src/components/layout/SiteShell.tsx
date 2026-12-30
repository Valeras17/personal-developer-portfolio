import type { ReactNode } from "react";
import type { PublicNavItem } from "@/lib/navigation";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

export interface SiteShellProps {
  children: ReactNode;
  siteTitle?: string;
  shortDescription?: string;
  navItems?: readonly PublicNavItem[];
}

export function SiteShell({ children, siteTitle, shortDescription, navItems }: SiteShellProps) {
  return (
    <div id="top" className="site-shell">
      <SiteHeader siteTitle={siteTitle} items={navItems} />
      <main id="main-content" tabIndex={-1} className="site-main">
        {children}
      </main>
      <SiteFooter siteTitle={siteTitle} shortDescription={shortDescription} items={navItems} />
    </div>
  );
}

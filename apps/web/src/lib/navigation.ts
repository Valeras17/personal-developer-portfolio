export interface PublicNavItem {
  id: "home" | "projects" | "about" | "skills" | "contact" | "resume";
  label: string;
  href: string;
  /**
   * Temporary routing guard for Phase 5 progressive delivery:
   * Routes not yet implemented remain visible in the navigation architecture
   * as accessible non-navigable placeholder links (`aria-disabled="true"`, no `href`)
   * so visitors never encounter broken 404 links. Flip to `true` as T5.2–T5.4 land.
   */
  implemented: boolean;
  plannedTask?: string;
}

export const SITE_IDENTITY = {
  title: "Personal Developer Portfolio",
  shortDescription: "Full-Stack software engineering portfolio.",
} as const;

export const PUBLIC_NAV_ITEMS: readonly PublicNavItem[] = [
  { id: "home", label: "Home", href: "/", implemented: true },
  { id: "projects", label: "Projects", href: "/projects", implemented: false, plannedTask: "T5.3" },
  { id: "about", label: "About", href: "/about", implemented: false, plannedTask: "T5.2" },
  { id: "skills", label: "Skills", href: "/skills", implemented: false, plannedTask: "T5.2" },
  { id: "contact", label: "Contact", href: "/contact", implemented: false, plannedTask: "T5.4" },
  { id: "resume", label: "Resume", href: "/cv", implemented: false, plannedTask: "T5.4" },
];

export function isNavItemActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

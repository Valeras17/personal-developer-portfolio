export interface AdminNavItem {
  id: "overview" | "profile" | "skills" | "cv" | "projects" | "media" | "messages" | "cloud-demo";
  label: string;
  href: string;
  description: string;
  /**
   * Progressive Phase 6 routing guard:
   * Routes not yet implemented remain visible in the workspace sidebar as accessible
   * non-navigable items (`aria-disabled="true"`) until T6.2–T6.4 implement them.
   */
  implemented: boolean;
  plannedTask?: string;
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/admin",
    description: "Workspace status and active session details.",
    implemented: true,
  },
  {
    id: "profile",
    label: "Profile & SEO",
    href: "/admin/profile",
    description: "Owner identity, about narrative, social links, and default SEO settings.",
    implemented: false,
    plannedTask: "T6.2",
  },
  {
    id: "skills",
    label: "Skills",
    href: "/admin/skills",
    description: "Categorized skills, proficiency labels, and ordering.",
    implemented: false,
    plannedTask: "T6.2",
  },
  {
    id: "cv",
    label: "CV / Resume",
    href: "/admin/cv",
    description: "Active downloadable PDF resume management.",
    implemented: false,
    plannedTask: "T6.2",
  },
  {
    id: "projects",
    label: "Projects",
    href: "/admin/projects",
    description: "Draft and published portfolio projects.",
    implemented: false,
    plannedTask: "T6.3",
  },
  {
    id: "media",
    label: "Media",
    href: "/admin/media",
    description: "Local images, short demonstration videos, and PDF documents.",
    implemented: false,
    plannedTask: "T6.3",
  },
  {
    id: "messages",
    label: "Messages",
    href: "/admin/messages",
    description: "Visitor contact inquiries inbox.",
    implemented: false,
    plannedTask: "T6.4",
  },
  {
    id: "cloud-demo",
    label: "Cloud Demo",
    href: "/admin/cloud-demo",
    description: "Isolated MongoDB Atlas CRUD demonstration module.",
    implemented: false,
    plannedTask: "T6.4",
  },
];

export function isAdminNavItemActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/admin") {
    return pathname === "/admin";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

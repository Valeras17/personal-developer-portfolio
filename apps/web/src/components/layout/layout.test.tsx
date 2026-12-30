import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isNavItemActive, PUBLIC_NAV_ITEMS, type PublicNavItem } from "@/lib/navigation";
import { Container, SiteFooter, SiteHeader, SiteShell } from "./index";

let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

describe("Shared layout shell and navigation components", () => {
  beforeEach(() => {
    mockPathname = "/";
  });

  it("renders semantic page landmarks (banner, navigation, main, contentinfo) inside SiteShell", () => {
    render(
      <SiteShell>
        <section>
          <h1>Page content</h1>
        </section>
      </SiteShell>,
    );

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Footer navigation" })).toBeInTheDocument();

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(
      within(main).getByRole("heading", { level: 1, name: "Page content" }),
    ).toBeInTheDocument();

    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });

  it("renders brand identity and all six active public navigation links", () => {
    render(<SiteHeader />);

    const brandLink = screen.getByRole("link", { name: "Personal Developer Portfolio" });
    expect(brandLink).toHaveAttribute("href", "/");

    const primaryNav = screen.getByRole("navigation", { name: "Primary navigation" });
    const homeLink = within(primaryNav).getByRole("link", { name: "Home" });
    expect(homeLink).toHaveAttribute("href", "/");
    expect(homeLink).toHaveAttribute("aria-current", "page");

    expect(within(primaryNav).getByRole("link", { name: "Projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(within(primaryNav).getByRole("link", { name: "About" })).toHaveAttribute(
      "href",
      "/about",
    );
    expect(within(primaryNav).getByRole("link", { name: "Skills" })).toHaveAttribute(
      "href",
      "/skills",
    );
    expect(within(primaryNav).getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      "/contact",
    );
    expect(within(primaryNav).getByRole("link", { name: "Resume" })).toHaveAttribute("href", "/cv");
  });

  it("renders accessible non-navigable placeholder links when an item is marked unimplemented", () => {
    const customItems: PublicNavItem[] = [
      { id: "home", label: "Home", href: "/", implemented: true },
      { id: "resume", label: "Resume", href: "/cv", implemented: false },
    ];
    render(<SiteHeader items={customItems} />);

    const primaryNav = screen.getByRole("navigation", { name: "Primary navigation" });
    const placeholder = within(primaryNav).getByRole("link", { name: "Resume" });
    expect(placeholder).toHaveAttribute("aria-disabled", "true");
    expect(placeholder).not.toHaveAttribute("href");
  });

  it("marks active route and nested subpaths when routes are enabled", () => {
    mockPathname = "/projects/distributed-cache";
    const enabledItems: PublicNavItem[] = PUBLIC_NAV_ITEMS.map((item) => ({
      ...item,
      implemented: true,
    }));

    render(<SiteHeader items={enabledItems} />);

    const primaryNav = screen.getByRole("navigation", { name: "Primary navigation" });
    const projectsLink = within(primaryNav).getByRole("link", { name: "Projects" });
    expect(projectsLink).toHaveAttribute("href", "/projects");
    expect(projectsLink).toHaveAttribute("aria-current", "page");

    const homeLink = within(primaryNav).getByRole("link", { name: "Home" });
    expect(homeLink).not.toHaveAttribute("aria-current");
  });

  it("toggles mobile menu state with aria-expanded and closes on Escape while restoring focus", () => {
    render(<SiteHeader />);

    const toggleButton = screen.getByRole("button", { name: "Open navigation menu" });
    const panelId = toggleButton.getAttribute("aria-controls");
    expect(panelId).toBe("mobile-nav-panel");
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");

    const panel = document.getElementById("mobile-nav-panel");
    expect(panel).not.toBeNull();
    expect(panel).toHaveAttribute("hidden");

    // Open mobile menu
    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(toggleButton).toHaveAccessibleName("Close navigation menu");
    expect(panel).not.toHaveAttribute("hidden");
    expect(panel).toHaveFocus();

    // Press Escape to close and restore keyboard focus to toggle button
    fireEvent.keyDown(document, { key: "Escape" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(toggleButton).toHaveAccessibleName("Open navigation menu");
    expect(panel).toHaveAttribute("hidden");
    expect(toggleButton).toHaveFocus();
  });

  it("closes mobile menu when clicking an active navigation link or clicking outside header", () => {
    render(
      <div>
        <SiteHeader />
        <div data-testid="outside">Outside area</div>
      </div>,
    );

    const toggleButton = screen.getByRole("button", { name: "Open navigation menu" });
    const panel = document.getElementById("mobile-nav-panel")!;

    // Open and click a live link inside mobile nav
    fireEvent.click(toggleButton);
    expect(panel).not.toHaveAttribute("hidden");
    const mobileHomeLink = within(panel).getByRole("link", { name: "Home" });
    fireEvent.click(mobileHomeLink);
    expect(panel).toHaveAttribute("hidden");
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");

    // Re-open and click outside
    fireEvent.click(toggleButton);
    expect(panel).not.toHaveAttribute("hidden");
    fireEvent.mouseDown(screen.getByTestId("outside"));
    expect(panel).toHaveAttribute("hidden");
  });

  it("renders SiteFooter with factual identity, footer navigation, and native back-to-top anchor", () => {
    render(<SiteFooter />);

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("Personal Developer Portfolio")).toBeInTheDocument();
    expect(
      within(footer).getByText("Full-Stack software engineering portfolio."),
    ).toBeInTheDocument();

    const footerNav = within(footer).getByRole("navigation", { name: "Footer navigation" });
    expect(within(footerNav).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");

    const backToTop = within(footer).getByRole("link", { name: "Back to top" });
    expect(backToTop).toHaveAttribute("href", "#top");
  });

  it("supports Container width variants and semantic elements", () => {
    const { container } = render(
      <Container as="section" size="narrow" className="custom-band">
        <p>Narrow content</p>
      </Container>,
    );

    const section = container.querySelector("section");
    expect(section).not.toBeNull();
    expect(section).toHaveClass("container", "container--narrow", "custom-band");
  });

  it("evaluates active route paths accurately", () => {
    expect(isNavItemActive("/", "/")).toBe(true);
    expect(isNavItemActive("/projects", "/")).toBe(false);
    expect(isNavItemActive("/projects", "/projects")).toBe(true);
    expect(isNavItemActive("/projects/my-app", "/projects")).toBe(true);
    expect(isNavItemActive("/projects-archive", "/projects")).toBe(false);
    expect(isNavItemActive(null, "/")).toBe(false);
  });
});

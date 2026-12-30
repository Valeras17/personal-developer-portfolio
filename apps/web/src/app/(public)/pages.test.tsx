import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiFetchResult,
  PublicAboutResponse,
  PublicProfileResponse,
  PublicProjectsResponse,
  PublicSkillsResponse,
} from "@/lib/public-api";

const mocks = vi.hoisted(() => ({
  getCachedPublicProfile: vi.fn<() => Promise<ApiFetchResult<PublicProfileResponse>>>(),
  getCachedPublicAbout: vi.fn<() => Promise<ApiFetchResult<PublicAboutResponse>>>(),
  getCachedPublicSkills: vi.fn<() => Promise<ApiFetchResult<PublicSkillsResponse>>>(),
  getCachedFeaturedProjects: vi.fn<() => Promise<ApiFetchResult<PublicProjectsResponse>>>(),
}));

vi.mock("@/lib/public-api", () => ({
  getCachedPublicProfile: mocks.getCachedPublicProfile,
  getCachedPublicAbout: mocks.getCachedPublicAbout,
  getCachedPublicSkills: mocks.getCachedPublicSkills,
  getCachedFeaturedProjects: mocks.getCachedFeaturedProjects,
}));

import HomePage, { generateMetadata as generateHomeMetadata } from "./page";
import AboutPage, { generateMetadata as generateAboutMetadata } from "./about/page";
import SkillsPage, { generateMetadata as generateSkillsMetadata } from "./skills/page";

const SAMPLE_PROFILE: PublicProfileResponse = {
  initialized: true,
  profile: {
    fullName: "Elena Vance",
    headline: "Full-Stack Systems Engineer",
    shortSummary: "Designing reliable TypeScript web applications and PostgreSQL backends.",
    location: "Tallinn, Estonia",
    availabilityText: "Available for full-stack roles",
    contactEmail: "elena@example.dev",
    socialLinks: {
      github: "https://github.com/elenavance",
      linkedin: "https://linkedin.com/in/elenavance",
    },
    hasCv: true,
    activeCvMediaId: "11111111-1111-4111-8111-111111111111",
    seo: {
      canonicalBaseUrl: "https://portfolio.example.dev",
      title: "Elena Vance — Full-Stack Systems Engineer",
      description: "Production TypeScript and PostgreSQL portfolio.",
      siteName: "Elena Vance",
      ogImageMediaId: null,
      socialLinks: {
        github: "https://github.com/elenavance",
      },
    },
  },
};

const SAMPLE_ABOUT: PublicAboutResponse = {
  initialized: true,
  about: {
    fullName: "Elena Vance",
    headline: "Full-Stack Systems Engineer",
    shortSummary: "Designing reliable TypeScript web applications and PostgreSQL backends.",
    aboutContent:
      "First biography paragraph describing backend architecture.\n\nSecond paragraph covering frontend engineering and accessibility.",
    location: "Tallinn, Estonia",
    availabilityText: "Available for full-stack roles",
    contactEmail: "elena@example.dev",
    socialLinks: {
      github: "https://github.com/elenavance",
    },
    hasCv: true,
    activeCvMediaId: "11111111-1111-4111-8111-111111111111",
  },
};

const SAMPLE_SKILLS: PublicSkillsResponse = {
  skills: [
    { id: "s1", category: "Backend", name: "PostgreSQL", proficiency: "Advanced", sortOrder: 0 },
    { id: "s2", category: "Backend", name: "Express 5", proficiency: "", sortOrder: 1 },
    { id: "s3", category: "Frontend", name: "Next.js", proficiency: "Production", sortOrder: 0 },
  ],
  categories: [
    {
      category: "Backend",
      skills: [
        {
          id: "s1",
          category: "Backend",
          name: "PostgreSQL",
          proficiency: "Advanced",
          sortOrder: 0,
        },
        { id: "s2", category: "Backend", name: "Express 5", proficiency: "", sortOrder: 1 },
      ],
    },
    {
      category: "Frontend",
      skills: [
        {
          id: "s3",
          category: "Frontend",
          name: "Next.js",
          proficiency: "Production",
          sortOrder: 0,
        },
      ],
    },
  ],
};

const SAMPLE_PROJECTS: PublicProjectsResponse = {
  projects: [
    {
      id: "p1",
      slug: "edge-portfolio",
      title: "Edge Portfolio Runtime",
      summary: "Self-hosted Next.js and Express monolith with local media streaming.",
      technologies: ["Next.js", "PostgreSQL", "Express"],
      repoUrl: "https://github.com/elenavance/edge-portfolio",
      liveUrl: "https://portfolio.example.dev",
      featured: true,
      sortOrder: 0,
      publishedAt: "2026-12-30T10:00:00.000Z",
      media: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          kind: "image",
          originalFilename: "preview.png",
          mimeType: "image/png",
          sizeBytes: 12000,
          altText: "Portfolio architecture overview",
          caption: "",
          sortOrder: 0,
        },
      ],
    },
  ],
};

describe("SSR Public Pages (Home, About, Skills)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders Home page with live API profile, featured projects, skills, CV download, and metadata", async () => {
    mocks.getCachedPublicProfile.mockResolvedValue({ ok: true, data: SAMPLE_PROFILE });
    mocks.getCachedFeaturedProjects.mockResolvedValue({ ok: true, data: SAMPLE_PROJECTS });
    mocks.getCachedPublicSkills.mockResolvedValue({ ok: true, data: SAMPLE_SKILLS });

    const meta = await generateHomeMetadata();
    expect(meta.title).toEqual({ absolute: "Elena Vance — Full-Stack Systems Engineer" });
    expect(meta.description).toBe("Production TypeScript and PostgreSQL portfolio.");
    expect(meta.alternates).toEqual({ canonical: "http://127.0.0.1:3000/" });
    expect(meta.openGraph).toMatchObject({
      type: "website",
      url: "http://127.0.0.1:3000/",
      siteName: "Elena Vance",
    });

    render(await HomePage());

    expect(screen.getByRole("heading", { level: 1, name: "Elena Vance" })).toBeInTheDocument();
    expect(screen.getByText("Full-Stack Systems Engineer")).toBeInTheDocument();
    expect(screen.getByText("Tallinn, Estonia")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(screen.getByRole("link", { name: "View all projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(screen.getByRole("link", { name: "Read about" })).toHaveAttribute("href", "/about");
    expect(screen.getByRole("link", { name: "Explore skills" })).toHaveAttribute("href", "/skills");
    expect(screen.getByRole("link", { name: "View resume" })).toHaveAttribute("href", "/cv");
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "/contact");

    expect(screen.getByRole("link", { name: "Edge Portfolio Runtime" })).toHaveAttribute(
      "href",
      "/projects/edge-portfolio",
    );
    expect(screen.getByRole("link", { name: "View project" })).toHaveAttribute(
      "href",
      "/projects/edge-portfolio",
    );
    expect(screen.getByAltText("Portfolio architecture overview")).toHaveAttribute(
      "src",
      "/media/22222222-2222-4222-8222-222222222222",
    );
    expect(screen.getByText("PostgreSQL")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "elena@example.dev" })).toHaveAttribute(
      "href",
      "mailto:elena@example.dev",
    );
  });

  it("keeps Home page operational when optional featured projects request fails", async () => {
    mocks.getCachedPublicProfile.mockResolvedValue({ ok: true, data: SAMPLE_PROFILE });
    mocks.getCachedFeaturedProjects.mockResolvedValue({ ok: false, reason: "unavailable" });
    mocks.getCachedPublicSkills.mockResolvedValue({
      ok: true,
      data: { skills: [], categories: [] },
    });

    render(await HomePage());

    expect(screen.getByRole("heading", { level: 1, name: "Elena Vance" })).toBeInTheDocument();
    expect(screen.getByText("Featured projects are temporarily unavailable")).toBeInTheDocument();
    expect(screen.getByText("No skills published yet")).toBeInTheDocument();
  });

  it("renders restrained fallback without fabricated data when Home profile is unavailable or uninitialized", async () => {
    mocks.getCachedPublicProfile.mockResolvedValue({ ok: false, reason: "unavailable" });
    mocks.getCachedFeaturedProjects.mockResolvedValue({ ok: false, reason: "unavailable" });
    mocks.getCachedPublicSkills.mockResolvedValue({ ok: false, reason: "unavailable" });

    const fallbackMeta = await generateHomeMetadata();
    expect(fallbackMeta.title).toEqual({ absolute: "Personal Developer Portfolio" });

    const { unmount } = render(await HomePage());
    expect(screen.getByText("Portfolio profile is temporarily unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Elena Vance")).not.toBeInTheDocument();
    unmount();

    mocks.getCachedPublicProfile.mockResolvedValue({
      ok: true,
      data: { initialized: false, profile: null },
    });
    render(await HomePage());
    expect(screen.getByText("Profile not initialized yet")).toBeInTheDocument();
  });

  it("renders About page with API paragraphs, metadata, optional details, and empty/error handling", async () => {
    mocks.getCachedPublicAbout.mockResolvedValue({ ok: true, data: SAMPLE_ABOUT });

    const meta = await generateAboutMetadata();
    expect(meta.title).toBe("About");
    expect(meta.description).toBe(SAMPLE_ABOUT.about?.shortSummary);
    expect(meta.alternates).toEqual({ canonical: "http://127.0.0.1:3000/about" });
    expect(meta.openGraph).toMatchObject({
      type: "profile",
      url: "http://127.0.0.1:3000/about",
    });

    const { unmount } = render(await AboutPage());
    expect(
      screen.getByRole("heading", { level: 1, name: "About Elena Vance" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("First biography paragraph describing backend architecture."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Second paragraph covering frontend engineering and accessibility."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download resume" })).toHaveAttribute(
      "href",
      "/media/11111111-1111-4111-8111-111111111111?download=1",
    );
    unmount();

    mocks.getCachedPublicAbout.mockResolvedValue({
      ok: true,
      data: { initialized: false, about: null },
    });
    const { unmount: unmountEmpty } = render(await AboutPage());
    expect(screen.getByText("About profile not published yet")).toBeInTheDocument();
    unmountEmpty();

    mocks.getCachedPublicAbout.mockResolvedValue({ ok: false, reason: "unavailable" });
    render(await AboutPage());
    expect(screen.getByText("About information is temporarily unavailable")).toBeInTheDocument();
  });

  it("renders Skills page preserving category order, omitting empty proficiency, and handling empty/unavailable states", async () => {
    const skillsMetadata = generateSkillsMetadata();
    expect(skillsMetadata.title).toBe("Skills");
    expect(skillsMetadata.alternates).toEqual({ canonical: "http://127.0.0.1:3000/skills" });

    mocks.getCachedPublicSkills.mockResolvedValue({ ok: true, data: SAMPLE_SKILLS });
    const { unmount } = render(await SkillsPage());

    expect(screen.getByRole("heading", { level: 1, name: "Skills" })).toBeInTheDocument();
    expect(screen.getByText("3 skills grouped across 2 categories.")).toBeInTheDocument();

    const categoryHeadings = screen.getAllByRole("heading", { level: 2 });
    expect(categoryHeadings.map((el) => el.textContent)).toEqual(["Backend", "Frontend"]);

    const backendSection = categoryHeadings[0]!.closest("section")!;
    const backendItems = within(backendSection).getAllByRole("listitem");
    expect(backendItems).toHaveLength(2);
    expect(backendItems[0]).toHaveTextContent("PostgreSQL");
    expect(backendItems[0]).toHaveTextContent("Advanced");
    expect(backendItems[1]).toHaveTextContent("Express 5");
    expect(backendItems[1]!.textContent?.trim()).toBe("Express 5");
    unmount();

    mocks.getCachedPublicSkills.mockResolvedValue({
      ok: true,
      data: { skills: [], categories: [] },
    });
    const { unmount: unmountEmpty } = render(await SkillsPage());
    expect(screen.getByText("No skills published yet")).toBeInTheDocument();
    unmountEmpty();

    mocks.getCachedPublicSkills.mockResolvedValue({ ok: false, reason: "unavailable" });
    render(await SkillsPage());
    expect(screen.getByText("Skills are temporarily unavailable")).toBeInTheDocument();
  });
});

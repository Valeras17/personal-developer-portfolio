import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicProjectDetailDto, PublicProjectSummaryDto } from "@portfolio/shared";
import type * as PublicApiModule from "@/lib/public-api";
import type {
  ApiFetchResult,
  PublicProfileResponse,
  PublicProjectDetailResponse,
  PublicProjectsResponse,
} from "@/lib/public-api";

const mocks = vi.hoisted(() => ({
  getCachedPublicProfile: vi.fn<() => Promise<ApiFetchResult<PublicProfileResponse>>>(),
  getCachedPublicProjects: vi.fn<() => Promise<ApiFetchResult<PublicProjectsResponse>>>(),
  getCachedPublicProjectBySlug:
    vi.fn<(slug: string) => Promise<ApiFetchResult<PublicProjectDetailResponse>>>(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/public-api", async (importOriginal) => {
  const actual = await importOriginal<typeof PublicApiModule>();
  return {
    ...actual,
    getCachedPublicProfile: mocks.getCachedPublicProfile,
    getCachedPublicProjects: mocks.getCachedPublicProjects,
    getCachedPublicProjectBySlug: mocks.getCachedPublicProjectBySlug,
  };
});

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
}));

import ProjectsPage, { generateMetadata as generateProjectsMetadata } from "./page";
import ProjectDetailPage, {
  generateMetadata as generateProjectDetailMetadata,
} from "./[slug]/page";
import ProjectNotFound from "./[slug]/not-found";

const GALLERY_PROJECTS: PublicProjectSummaryDto[] = [
  {
    id: "proj-1",
    slug: "edge-portfolio",
    title: "Edge Portfolio Runtime",
    summary: "Self-hosted Next.js and Express monolith deployed on Termux.",
    technologies: ["Next.js", "PostgreSQL", "Express"],
    repoUrl: "https://github.com/example/edge-portfolio",
    liveUrl: "https://edge-portfolio.example.dev",
    featured: true,
    sortOrder: 0,
    publishedAt: "2026-12-20T12:00:00.000Z",
    media: [
      {
        id: "img-1",
        kind: "image",
        originalFilename: "cover.png",
        mimeType: "image/png",
        sizeBytes: 24500,
        altText: "Edge Portfolio architecture diagram",
        caption: "System topology",
        sortOrder: 0,
      },
    ],
  },
  {
    id: "proj-2",
    slug: "telemetry-collector",
    title: "Telemetry Collector",
    summary: "High-throughput ingestion worker written in TypeScript.",
    technologies: ["TypeScript", "PostgreSQL"],
    repoUrl: null,
    liveUrl: null,
    featured: false,
    sortOrder: 1,
    publishedAt: "2026-11-10T09:00:00.000Z",
    media: [],
  },
];

const DETAIL_PROJECT: PublicProjectDetailDto = {
  ...GALLERY_PROJECTS[0]!,
  purpose: "Build a portable portfolio running on constrained ARM64 hardware.",
  challenges: "Handling HTTP byte ranges through Nginx and avoiding native sharp binaries.",
  implementation:
    "Compiled standalone Next.js output on Windows and streamed local media directly from Express.\n\nAdded PostgreSQL metadata and magic-byte validation.",
  media: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      kind: "image",
      originalFilename: "arch.png",
      mimeType: "image/png",
      sizeBytes: 24500,
      altText: "Edge Portfolio architecture diagram",
      caption: "Reverse proxy and API topology",
      sortOrder: 0,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      kind: "image",
      originalFilename: "dashboard.webp",
      mimeType: "image/webp",
      sizeBytes: 31200,
      altText: "Admin dashboard screen",
      caption: "",
      sortOrder: 1,
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      kind: "video",
      originalFilename: "demo.mp4",
      mimeType: "video/mp4",
      sizeBytes: 4_200_000,
      altText: "Live project walkthrough video",
      caption: "HTTP Range seeking demo",
      sortOrder: 2,
    },
    {
      id: "44444444-4444-4444-8444-444444444444",
      kind: "document",
      originalFilename: "architecture-slides.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1_572_864,
      altText: "",
      caption: "Architecture presentation",
      sortOrder: 3,
    },
  ],
};

describe("Projects Gallery (/projects) and Project Detail (/projects/[slug])", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCachedPublicProfile.mockResolvedValue({
      ok: true,
      data: { initialized: false, profile: null },
    });
  });

  it("renders Projects Gallery with API projects, internal slug links, real technology filters, and interactive All/reset", async () => {
    const projectsMetadata = generateProjectsMetadata();
    expect(projectsMetadata.title).toBe("Projects");
    expect(projectsMetadata.alternates).toEqual({
      canonical: "http://127.0.0.1:3000/projects",
    });

    mocks.getCachedPublicProjects.mockResolvedValue({
      ok: true,
      data: { projects: GALLERY_PROJECTS },
    });

    render(await ProjectsPage({}));

    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();

    const filterGroup = screen.getByRole("group", { name: "Filter projects by technology" });
    const allButton = within(filterGroup).getByRole("button", { name: "All (2)" });
    expect(allButton).toHaveAttribute("aria-pressed", "true");

    // Only actual technologies from returned projects appear as filters
    const filterButtons = within(filterGroup).getAllByRole("button");
    expect(filterButtons.map((b) => b.textContent)).toEqual([
      "All (2)",
      "Express",
      "Next.js",
      "PostgreSQL",
      "TypeScript",
    ]);

    expect(screen.getByRole("link", { name: "Edge Portfolio Runtime" })).toHaveAttribute(
      "href",
      "/projects/edge-portfolio",
    );
    expect(screen.getByRole("link", { name: "Telemetry Collector" })).toHaveAttribute(
      "href",
      "/projects/telemetry-collector",
    );

    // Filter to TypeScript -> only Telemetry Collector remains
    const tsButton = within(filterGroup).getByRole("button", { name: "TypeScript" });
    fireEvent.click(tsButton);
    expect(tsButton).toHaveAttribute("aria-pressed", "true");
    expect(allButton).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("link", { name: "Edge Portfolio Runtime" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Telemetry Collector" })).toBeInTheDocument();

    // Reset via All button -> both projects return in deterministic order
    fireEvent.click(allButton);
    expect(allButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: "Edge Portfolio Runtime" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Telemetry Collector" })).toBeInTheDocument();
  });

  it("handles invalid query parameter filters, empty gallery, and unavailable API safely", async () => {
    mocks.getCachedPublicProjects.mockResolvedValue({
      ok: true,
      data: { projects: GALLERY_PROJECTS },
    });

    const { unmount } = render(
      await ProjectsPage({ searchParams: Promise.resolve({ technology: "NonExistentTech" }) }),
    );
    expect(screen.getByText("Unknown technology filter")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edge Portfolio Runtime" })).toBeInTheDocument();
    unmount();

    mocks.getCachedPublicProjects.mockResolvedValue({
      ok: true,
      data: { projects: [] },
    });
    const { unmount: unmountEmpty } = render(await ProjectsPage({}));
    expect(screen.getByText("No published projects yet")).toBeInTheDocument();
    unmountEmpty();

    mocks.getCachedPublicProjects.mockResolvedValue({ ok: false, reason: "unavailable" });
    render(await ProjectsPage({}));
    expect(screen.getByText("Projects are temporarily unavailable")).toBeInTheDocument();
  });

  it("renders Project Detail with images + keyboard lightbox, native HTML5 video, narrative, documents, and metadata", async () => {
    mocks.getCachedPublicProjectBySlug.mockResolvedValue({
      ok: true,
      data: { project: DETAIL_PROJECT },
    });

    const meta = await generateProjectDetailMetadata({
      params: Promise.resolve({ slug: "edge-portfolio" }),
    });
    expect(meta.title).toBe("Edge Portfolio Runtime");
    expect(meta.description).toBe(DETAIL_PROJECT.summary);
    expect(meta.alternates).toEqual({
      canonical: "http://127.0.0.1:3000/projects/edge-portfolio",
    });
    expect(meta.openGraph).toMatchObject({
      type: "article",
      url: "http://127.0.0.1:3000/projects/edge-portfolio",
      images: [
        {
          url: "http://127.0.0.1:3000/media/11111111-1111-4111-8111-111111111111",
          alt: "Edge Portfolio architecture diagram",
          type: "image/png",
        },
      ],
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });

    const { container } = render(
      await ProjectDetailPage({ params: Promise.resolve({ slug: "edge-portfolio" }) }),
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Edge Portfolio Runtime" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to projects" })).toHaveAttribute(
      "href",
      "/projects",
    );

    // Narrative sections
    expect(
      screen.getByText("Build a portable portfolio running on constrained ARM64 hardware."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Added PostgreSQL metadata and magic-byte validation."),
    ).toBeInTheDocument();

    // Multiple images in API order & keyboard-accessible lightbox
    const firstTrigger = screen.getByRole("button", {
      name: "Enlarge image: Edge Portfolio architecture diagram",
    });
    fireEvent.click(firstTrigger);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Image 1 of 2")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(within(dialog).getByText("Image 2 of 2")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(firstTrigger).toHaveFocus();

    // Native HTML5 video using public /media/:id URL and controls
    const videoEl = container.querySelector("video");
    expect(videoEl).not.toBeNull();
    expect(videoEl).toHaveAttribute("controls");
    expect(videoEl).toHaveAttribute("preload", "metadata");
    expect(videoEl).toHaveAttribute("aria-label", "Live project walkthrough video");
    const sourceEl = videoEl?.querySelector("source");
    expect(sourceEl).toHaveAttribute("src", "/media/33333333-3333-4333-8333-333333333333");
    expect(sourceEl).toHaveAttribute("type", "video/mp4");

    // Public document links without internal storage paths
    expect(screen.getByText("Architecture presentation")).toBeInTheDocument();
    expect(screen.getByText("PDF document · 1.5 MB")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute(
      "href",
      "/media/44444444-4444-4444-8444-444444444444",
    );
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      "/media/44444444-4444-4444-8444-444444444444?download=1",
    );
    expect(container.textContent).not.toContain("storageKey");
    expect(container.textContent).not.toContain(".local-data");
  });

  it("calls notFound() on unknown/unpublished slug, keeps backend outage distinct from 404, and renders ProjectNotFound", async () => {
    mocks.getCachedPublicProjectBySlug.mockResolvedValue({ ok: false, reason: "not_found" });

    const notFoundMeta = await generateProjectDetailMetadata({
      params: Promise.resolve({ slug: "draft-or-missing" }),
    });
    expect(notFoundMeta.title).toBe("Project not found");

    await expect(
      ProjectDetailPage({ params: Promise.resolve({ slug: "draft-or-missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalledTimes(1);

    // Backend unavailable must NOT call notFound()
    mocks.notFound.mockClear();
    mocks.getCachedPublicProjectBySlug.mockResolvedValue({ ok: false, reason: "unavailable" });

    const downMeta = await generateProjectDetailMetadata({
      params: Promise.resolve({ slug: "edge-portfolio" }),
    });
    expect(downMeta.title).toBe("Project");

    const { unmount } = render(
      await ProjectDetailPage({ params: Promise.resolve({ slug: "edge-portfolio" }) }),
    );
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(screen.getByText("Project details are temporarily unavailable")).toBeInTheDocument();
    unmount();

    // Dedicated not-found view links cleanly back to /projects
    render(<ProjectNotFound />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Project not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse all projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
  });
});

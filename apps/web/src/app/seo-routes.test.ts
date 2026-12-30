import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as PublicApiModule from "@/lib/public-api";
import type {
  ApiFetchResult,
  PublicCvFileInfo,
  PublicProfileResponse,
  PublicProjectsResponse,
} from "@/lib/public-api";

const mocks = vi.hoisted(() => ({
  getPublicProfile: vi.fn<() => Promise<ApiFetchResult<PublicProfileResponse>>>(),
  getPublicProjects: vi.fn<() => Promise<ApiFetchResult<PublicProjectsResponse>>>(),
  getPublicCvFileInfo: vi.fn<(mediaId: string) => Promise<ApiFetchResult<PublicCvFileInfo>>>(),
}));

vi.mock("@/lib/public-api", async (importOriginal) => {
  const actual = await importOriginal<typeof PublicApiModule>();
  return {
    ...actual,
    getPublicProfile: mocks.getPublicProfile,
    getPublicProjects: mocks.getPublicProjects,
    getPublicCvFileInfo: mocks.getPublicCvFileInfo,
  };
});

import robots from "./robots";
import sitemap from "./sitemap";

describe("Next.js Metadata Routes (/sitemap.xml and /robots.txt)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("generates robots.txt allowing public pages & media while disallowing /admin and /api", () => {
    const result = robots();
    expect(result.sitemap).toBe("http://127.0.0.1:3000/sitemap.xml");
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    expect(rules[0]).toMatchObject({
      userAgent: "*",
      allow: ["/", "/media/"],
      disallow: ["/admin", "/admin/", "/api", "/api/"],
    });
  });

  it("generates sitemap with static routes, deliverable /cv, and published validated projects only", async () => {
    mocks.getPublicProfile.mockResolvedValue({
      ok: true,
      data: {
        initialized: true,
        profile: {
          fullName: "Elena Vance",
          headline: "Engineer",
          shortSummary: "Summary",
          location: "",
          availabilityText: "",
          contactEmail: "elena@example.dev",
          socialLinks: {},
          hasCv: true,
          activeCvMediaId: "11111111-1111-4111-8111-111111111111",
          seo: {
            canonicalBaseUrl: "http://127.0.0.1:3000",
            title: "Elena Vance",
            description: "Summary",
            siteName: "Elena Vance",
            ogImageMediaId: null,
            socialLinks: {},
          },
        },
      },
    });
    mocks.getPublicCvFileInfo.mockResolvedValue({
      ok: true,
      data: { filename: "cv.pdf", sizeBytes: 100_000, contentType: "application/pdf" },
    });
    mocks.getPublicProjects.mockResolvedValue({
      ok: true,
      data: {
        projects: [
          {
            id: "p1",
            slug: "edge-portfolio",
            title: "Edge Portfolio",
            summary: "Summary",
            technologies: [],
            repoUrl: null,
            liveUrl: null,
            featured: true,
            sortOrder: 0,
            publishedAt: "2026-12-30T10:00:00.000Z",
            media: [],
          },
          {
            // Duplicate slug must be deduplicated
            id: "p1-dup",
            slug: "edge-portfolio",
            title: "Edge Portfolio Dup",
            summary: "Summary",
            technologies: [],
            repoUrl: null,
            liveUrl: null,
            featured: false,
            sortOrder: 1,
            publishedAt: null,
            media: [],
          },
          {
            // Malformed slug must be skipped safely
            id: "p-bad",
            slug: "../admin/secret",
            title: "Bad Slug",
            summary: "Summary",
            technologies: [],
            repoUrl: null,
            liveUrl: null,
            featured: false,
            sortOrder: 2,
            publishedAt: null,
            media: [],
          },
        ],
      },
    });

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);

    expect(urls).toEqual([
      "http://127.0.0.1:3000/",
      "http://127.0.0.1:3000/about",
      "http://127.0.0.1:3000/skills",
      "http://127.0.0.1:3000/projects",
      "http://127.0.0.1:3000/contact",
      "http://127.0.0.1:3000/cv",
      "http://127.0.0.1:3000/projects/edge-portfolio",
    ]);

    const projectEntry = entries.find((e) => e.url.endsWith("/projects/edge-portfolio"));
    expect(projectEntry?.lastModified).toEqual(new Date("2026-12-30T10:00:00.000Z"));
    expect(urls.some((u) => u.includes("/admin") || u.includes("/api"))).toBe(false);
  });

  it("omits /cv when no deliverable CV exists and falls back cleanly to static routes when API is unavailable", async () => {
    mocks.getPublicProfile.mockResolvedValue({ ok: false, reason: "unavailable" });
    mocks.getPublicProjects.mockResolvedValue({ ok: false, reason: "unavailable" });

    const fallbackEntries = await sitemap();
    expect(fallbackEntries.map((e) => e.url)).toEqual([
      "http://127.0.0.1:3000/",
      "http://127.0.0.1:3000/about",
      "http://127.0.0.1:3000/skills",
      "http://127.0.0.1:3000/projects",
      "http://127.0.0.1:3000/contact",
    ]);

    // When profile has activeCvMediaId but HEAD returns 404, /cv is also excluded
    mocks.getPublicProfile.mockResolvedValue({
      ok: true,
      data: {
        initialized: true,
        profile: {
          fullName: "Elena Vance",
          headline: "Engineer",
          shortSummary: "Summary",
          location: "",
          availabilityText: "",
          contactEmail: "elena@example.dev",
          socialLinks: {},
          hasCv: true,
          activeCvMediaId: "11111111-1111-4111-8111-111111111111",
          seo: {
            canonicalBaseUrl: "http://127.0.0.1:3000",
            title: "Elena Vance",
            description: "Summary",
            siteName: "Elena Vance",
            ogImageMediaId: null,
            socialLinks: {},
          },
        },
      },
    });
    mocks.getPublicCvFileInfo.mockResolvedValue({ ok: false, reason: "not_found" });
    mocks.getPublicProjects.mockResolvedValue({ ok: true, data: { projects: [] } });

    const noCvEntries = await sitemap();
    expect(noCvEntries.map((e) => e.url)).not.toContain("http://127.0.0.1:3000/cv");
  });
});

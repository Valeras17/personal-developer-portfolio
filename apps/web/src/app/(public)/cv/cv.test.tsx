import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as PublicApiModule from "@/lib/public-api";
import type { ApiFetchResult, PublicCvFileInfo, PublicProfileResponse } from "@/lib/public-api";

const mocks = vi.hoisted(() => ({
  getCachedPublicProfile: vi.fn<() => Promise<ApiFetchResult<PublicProfileResponse>>>(),
  getCachedPublicCvFileInfo:
    vi.fn<(mediaId: string) => Promise<ApiFetchResult<PublicCvFileInfo>>>(),
}));

vi.mock("@/lib/public-api", async (importOriginal) => {
  const actual = await importOriginal<typeof PublicApiModule>();
  return {
    ...actual,
    getCachedPublicProfile: mocks.getCachedPublicProfile,
    getCachedPublicCvFileInfo: mocks.getCachedPublicCvFileInfo,
  };
});

import CvPage, { generateMetadata as generateCvMetadata } from "./page";

const PROFILE_WITH_CV: PublicProfileResponse = {
  initialized: true,
  profile: {
    fullName: "Elena Vance",
    headline: "Full-Stack Systems Engineer",
    shortSummary: "Designing reliable web systems.",
    location: "Tallinn",
    availabilityText: "Open",
    contactEmail: "elena@example.dev",
    socialLinks: {},
    hasCv: true,
    activeCvMediaId: "11111111-1111-4111-8111-111111111111",
    seo: {
      canonicalBaseUrl: "https://portfolio.example.dev",
      title: "Elena Vance",
      description: "Portfolio",
      siteName: "Elena Vance",
      ogImageMediaId: null,
      socialLinks: {},
    },
  },
};

describe("Resume / CV Page (/cv)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("embeds the active CV PDF directly via /media/:id with Download PDF and Open in new tab controls (BUG-004)", async () => {
    mocks.getCachedPublicProfile.mockResolvedValue({ ok: true, data: PROFILE_WITH_CV });
    mocks.getCachedPublicCvFileInfo.mockResolvedValue({
      ok: true,
      data: {
        filename: "Elena_Vance_Resume.pdf",
        sizeBytes: 307_200,
        contentType: "application/pdf",
      },
    });

    const meta = await generateCvMetadata();
    expect(meta.title).toBe("Resume / CV");
    expect(meta.description).toBe(
      "View or download the current PDF resume for Elena Vance — Full-Stack Systems Engineer.",
    );
    expect(meta.alternates).toEqual({ canonical: "http://127.0.0.1:3000/cv" });
    expect(meta.openGraph).toMatchObject({
      title: "Resume / CV | Elena Vance",
      description: meta.description,
      url: "http://127.0.0.1:3000/cv",
    });
    expect(meta.robots).toBeUndefined();

    const { container } = render(await CvPage());

    expect(screen.getByRole("heading", { level: 1, name: "Resume / CV" })).toBeInTheDocument();
    expect(screen.getByText("Elena_Vance_Resume.pdf")).toBeInTheDocument();
    expect(screen.getByText("PDF document · 300 KB")).toBeInTheDocument();

    const frame = screen.getByTitle("Elena_Vance_Resume.pdf");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", "/media/11111111-1111-4111-8111-111111111111#view=FitH");

    const downloadLink = screen.getByRole("link", { name: "Download PDF" });
    expect(downloadLink).toHaveAttribute(
      "href",
      "/media/11111111-1111-4111-8111-111111111111?download=1",
    );
    expect(downloadLink).toHaveAttribute("download", "Elena_Vance_Resume.pdf");

    const openLink = screen.getByRole("link", { name: "Open in new tab" });
    expect(openLink).toHaveAttribute("href", "/media/11111111-1111-4111-8111-111111111111");
    expect(openLink).toHaveAttribute("target", "_blank");
    expect(openLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(container.textContent).not.toContain("storageKey");
    expect(container.textContent).not.toContain(".local-data");
  });

  it("shows intentional empty state with noindex metadata when no active CV exists or file is missing", async () => {
    mocks.getCachedPublicProfile.mockResolvedValue({
      ok: true,
      data: {
        initialized: true,
        profile: {
          ...PROFILE_WITH_CV.profile!,
          hasCv: false,
          activeCvMediaId: null,
        },
      },
    });

    const meta = await generateCvMetadata();
    expect(meta.robots).toEqual({ index: false, follow: true });

    const { container, unmount } = render(await CvPage());
    expect(screen.getByText("No resume is currently available")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.queryByRole("link", { name: "Download PDF" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open in new tab" })).not.toBeInTheDocument();
    unmount();

    // Active ID present in profile, but HEAD returns 404 -> still safe empty state
    mocks.getCachedPublicProfile.mockResolvedValue({ ok: true, data: PROFILE_WITH_CV });
    mocks.getCachedPublicCvFileInfo.mockResolvedValue({ ok: false, reason: "not_found" });

    const { container: missingContainer } = render(await CvPage());
    expect(screen.getByText("No resume is currently available")).toBeInTheDocument();
    expect(missingContainer.querySelector("iframe")).toBeNull();
    expect(screen.queryByRole("link", { name: "Download PDF" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open in new tab" })).not.toBeInTheDocument();
  });

  it("distinguishes API unavailability from an absent CV", async () => {
    mocks.getCachedPublicProfile.mockResolvedValue({ ok: false, reason: "unavailable" });

    render(await CvPage());
    expect(screen.getByText("Resume information is temporarily unavailable")).toBeInTheDocument();
    expect(screen.queryByText("No resume is currently available")).not.toBeInTheDocument();
  });
});

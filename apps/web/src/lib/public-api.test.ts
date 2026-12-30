import { describe, expect, it, vi } from "vitest";
import {
  formatFileSize,
  getFeaturedProjects,
  getPublicAbout,
  getPublicProfile,
  getPublicProjectBySlug,
  getPublicProjects,
  getPublicSkills,
} from "./public-api";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("public-api server-side fetcher", () => {
  it("fetches /api/profile with cache: no-store and returns validated payload", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      mockJsonResponse({
        initialized: true,
        profile: {
          fullName: "Ada Lovelace",
          headline: "Full-Stack Engineer",
          shortSummary: "Builds reliable systems.",
          location: "London",
          availabilityText: "Open to opportunities",
          contactEmail: "ada@example.com",
          socialLinks: {},
          hasCv: false,
          activeCvMediaId: null,
          seo: {
            canonicalBaseUrl: "https://example.com",
            title: "Ada Lovelace",
            description: "Builds reliable systems.",
            siteName: "Ada Lovelace",
            ogImageMediaId: null,
            socialLinks: {},
          },
        },
      }),
    );

    const result = await getPublicProfile({
      fetchImpl: fetchMock,
      baseUrl: "http://127.0.0.1:4000/",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.initialized).toBe(true);
      expect(result.data.profile?.fullName).toBe("Ada Lovelace");
    }

    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:4000/api/profile",
      expect.objectContaining({
        method: "GET",
        cache: "no-store",
      }),
    );
  });

  it("distinguishes valid uninitialized responses from unavailable backend failures", async () => {
    const uninitFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(mockJsonResponse({ initialized: false, about: null }));

    const uninitResult = await getPublicAbout({
      fetchImpl: uninitFetch,
      baseUrl: "http://127.0.0.1:4000",
    });
    expect(uninitResult).toEqual({ ok: true, data: { initialized: false, about: null } });

    const errorFetch = vi.fn<typeof fetch>().mockResolvedValue(mockJsonResponse({}, 503));
    const errorResult = await getPublicAbout({
      fetchImpl: errorFetch,
      baseUrl: "http://127.0.0.1:4000",
    });
    expect(errorResult).toEqual({ ok: false, reason: "unavailable" });
  });

  it("handles network failures and malformed JSON payloads gracefully", async () => {
    const networkFailure = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("ECONNREFUSED 127.0.0.1:4000"));

    expect(
      await getPublicSkills({ fetchImpl: networkFailure, baseUrl: "http://127.0.0.1:4000" }),
    ).toEqual({ ok: false, reason: "unavailable" });

    const malformed = vi
      .fn<typeof fetch>()
      .mockResolvedValue(mockJsonResponse({ unexpected: true }, 200));

    expect(
      await getFeaturedProjects({ fetchImpl: malformed, baseUrl: "http://127.0.0.1:4000" }),
    ).toEqual({ ok: false, reason: "invalid_response" });
  });

  it("distinguishes project 404/invalid slug from backend 503 unavailability and formats file sizes", async () => {
    const notFoundFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(mockJsonResponse({ error: { code: "NOT_FOUND" } }, 404));

    expect(
      await getPublicProjectBySlug("missing-project", {
        fetchImpl: notFoundFetch,
        baseUrl: "http://127.0.0.1:4000",
      }),
    ).toEqual({ ok: false, reason: "not_found" });

    // Invalid slug format fails fast as not_found without calling backend
    const spyFetch = vi.fn<typeof fetch>();
    expect(
      await getPublicProjectBySlug("../invalid/slug", {
        fetchImpl: spyFetch,
        baseUrl: "http://127.0.0.1:4000",
      }),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(spyFetch).not.toHaveBeenCalled();

    const downFetch = vi.fn<typeof fetch>().mockResolvedValue(mockJsonResponse({}, 503));
    expect(
      await getPublicProjects({ fetchImpl: downFetch, baseUrl: "http://127.0.0.1:4000" }),
    ).toEqual({ ok: false, reason: "unavailable" });

    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(1_572_864)).toBe("1.5 MB");
  });
});

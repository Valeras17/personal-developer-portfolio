import { describe, expect, it, vi } from "vitest";
import {
  getFeaturedProjects,
  getPublicAbout,
  getPublicProfile,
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
});

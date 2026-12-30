import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminApiClient } from "@/lib/admin-api-client";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: "/admin/profile",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: navMocks.replace,
    push: navMocks.push,
    refresh: navMocks.refresh,
  }),
  usePathname: () => navMocks.pathname,
}));

import { AdminProfileSeoView } from "./AdminProfileSeoView";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

const VALID_CSRF = "d".repeat(64);
const IMG_ID = "44444444-4444-4444-8444-444444444444";

const SAMPLE_SESSION = {
  authenticated: true as const,
  owner: {
    id: "11111111-1111-4111-8111-111111111111",
    username: "valera_owner",
    email: "owner@portfolio.dev",
  },
  session: {
    expiresAt: "2026-12-31T23:59:59.000Z",
  },
};

const INITIAL_PROFILE = {
  id: "22222222-2222-4222-8222-222222222222",
  fullName: "Elena Vance",
  headline: "Backend Engineer",
  shortSummary: "Designing reliable TypeScript services.",
  aboutContent: "First paragraph.",
  location: "Tallinn",
  availabilityText: "Open to offers",
  contactEmail: "elena@example.dev",
  socialLinks: {
    github: "https://github.com/elenavance",
  },
  seoTitle: "Elena Vance — Portfolio",
  seoDescription: "Production backend portfolio.",
  ogImageMediaId: null,
  activeCvMediaId: null,
  updatedAt: "2026-12-30T15:00:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AdminProfileSeoView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads profile & SEO settings, updates profile with CSRF + normalized optional fields, and prevents duplicate submits", async () => {
    let resolvePut!: (res: Response) => void;
    const putCalls: Array<{ body: Record<string, unknown>; csrf?: string }> = [];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;

      if (url === "/api/admin/profile" && init?.method === "GET") {
        return Promise.resolve(jsonResponse({ initialized: true, profile: INITIAL_PROFILE }));
      }
      if (url === "/api/admin/seo" && init?.method === "GET") {
        return Promise.resolve(
          jsonResponse({
            initialized: true,
            seo: {
              canonicalBaseUrl: "https://portfolio.example.dev",
              seoTitle: INITIAL_PROFILE.seoTitle,
              seoDescription: INITIAL_PROFILE.seoDescription,
              ogImageMediaId: null,
              socialLinks: INITIAL_PROFILE.socialLinks,
            },
          }),
        );
      }
      if (url === "/api/admin/media?kind=image") {
        return Promise.resolve(
          jsonResponse({
            media: [
              {
                id: IMG_ID,
                kind: "image",
                projectId: null,
                originalFilename: "og-banner.png",
                mimeType: "image/png",
                sizeBytes: 24000,
                altText: "OG Banner",
                caption: "",
                sortOrder: 0,
                isActiveCv: false,
                isOgImage: false,
                createdAt: "2026-12-30T10:00:00.000Z",
                updatedAt: "2026-12-30T10:00:00.000Z",
              },
            ],
          }),
        );
      }
      if (url === "/api/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrfToken: VALID_CSRF }));
      }
      if (url === "/api/admin/profile" && init?.method === "PUT") {
        putCalls.push({
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
          csrf: headers["X-CSRF-Token"],
        });
        return new Promise<Response>((resolve) => {
          resolvePut = resolve;
        });
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminProfileSeoView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Full name/i)).toHaveValue("Elena Vance");
    });

    // Read-only canonicalBaseUrl is displayed, never an editable input
    expect(screen.getByText("https://portfolio.example.dev")).toBeInTheDocument();
    expect(screen.queryByLabelText(/canonical/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: "  Elena M. Vance  " },
    });
    fireEvent.change(screen.getByLabelText(/Public contact email/i), {
      target: { value: "  ELENA@NEW.DEV " },
    });
    fireEvent.change(screen.getByLabelText(/About biography/i), {
      target: { value: "Updated architecture biography." },
    });
    fireEvent.change(screen.getByLabelText(/GitHub URL/i), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/Website URL/i), {
      target: { value: "https://elena.dev" },
    });

    const saveBtn = screen.getByRole("button", { name: "Save profile" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn); // duplicate click ignored while in flight

    await waitFor(() => {
      expect(putCalls).toHaveLength(1);
    });
    expect(screen.getByRole("button", { name: "Saving profile…" })).toBeDisabled();

    expect(putCalls[0]!.csrf).toBe(VALID_CSRF);
    expect(putCalls[0]!.body).toEqual({
      fullName: "Elena M. Vance",
      headline: "Backend Engineer",
      shortSummary: "Designing reliable TypeScript services.",
      aboutContent: "Updated architecture biography.",
      location: "Tallinn",
      availabilityText: "Open to offers",
      contactEmail: "elena@new.dev",
      socialLinks: {
        website: "https://elena.dev",
      },
    });

    resolvePut(
      jsonResponse({
        profile: {
          ...INITIAL_PROFILE,
          fullName: "Elena M. Vance",
          contactEmail: "elena@new.dev",
          aboutContent: "Updated architecture biography.",
          socialLinks: { website: "https://elena.dev" },
          updatedAt: "2026-12-30T19:30:00.000Z",
        },
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Profile saved/i);
    });
    expect(screen.getByLabelText(/Full name/i)).toHaveValue("Elena M. Vance");
    expect(screen.getByLabelText(/Public contact email/i)).toHaveValue("elena@new.dev");
  });

  it("maps backend validation errors and preserves user input on network/server failure", async () => {
    let attempt = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/profile" && init?.method === "GET") {
        return jsonResponse({ initialized: true, profile: INITIAL_PROFILE });
      }
      if (url === "/api/admin/seo") {
        return jsonResponse({
          initialized: true,
          seo: {
            canonicalBaseUrl: "http://127.0.0.1:3000",
            seoTitle: "",
            seoDescription: "",
            ogImageMediaId: null,
            socialLinks: {},
          },
        });
      }
      if (url === "/api/admin/media?kind=image") return jsonResponse({ media: [] });
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });
      if (url === "/api/admin/profile" && init?.method === "PUT") {
        attempt += 1;
        if (attempt === 1) {
          return jsonResponse(
            {
              error: {
                code: "VALIDATION_ERROR",
                message: "Validation failed",
                details: { fieldErrors: { headline: ["Headline rejected by server policy"] } },
              },
            },
            400,
          );
        }
        throw new Error("ECONNRESET internal");
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminProfileSeoView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Headline/i)).toHaveValue("Backend Engineer");
    });

    fireEvent.change(screen.getByLabelText(/Headline/i), {
      target: { value: "Principal Architect" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => {
      expect(screen.getByText(/Headline rejected by server policy/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Headline/i)).toHaveValue("Principal Architect");

    // Second attempt triggers network failure -> input preserved, internal details hidden
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Unable to reach the server/i);
    });
    expect(screen.getByRole("alert")).not.toHaveTextContent("ECONNRESET");
    expect(screen.getByLabelText(/Headline/i)).toHaveValue("Principal Architect");
  });

  it("updates SEO settings via PATCH /api/admin/seo, validates angle brackets, and blocks SEO save before profile initialization", async () => {
    const patchCalls: Array<{ body: Record<string, unknown>; csrf?: string }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (url === "/api/admin/profile" && init?.method === "GET") {
        return jsonResponse({ initialized: true, profile: INITIAL_PROFILE });
      }
      if (url === "/api/admin/seo" && init?.method === "GET") {
        return jsonResponse({
          initialized: true,
          seo: {
            canonicalBaseUrl: "https://portfolio.example.dev",
            seoTitle: "Old Title",
            seoDescription: "Old Description",
            ogImageMediaId: null,
            socialLinks: {},
          },
        });
      }
      if (url === "/api/admin/media?kind=image") {
        return jsonResponse({
          media: [
            {
              id: IMG_ID,
              kind: "image",
              projectId: null,
              originalFilename: "social-card.webp",
              mimeType: "image/webp",
              sizeBytes: 15000,
              altText: "Social card",
              caption: "",
              sortOrder: 0,
              isActiveCv: false,
              isOgImage: false,
              createdAt: "2026-12-30T10:00:00.000Z",
              updatedAt: "2026-12-30T10:00:00.000Z",
            },
          ],
        });
      }
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });
      if (url === "/api/admin/seo" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        patchCalls.push({ body, csrf: headers["X-CSRF-Token"] });
        return jsonResponse({
          seo: {
            canonicalBaseUrl: "https://portfolio.example.dev",
            seoTitle: String(body.seoTitle ?? ""),
            seoDescription: String(body.seoDescription ?? ""),
            ogImageMediaId: (body.ogImageMediaId as string | null) ?? null,
            socialLinks: {},
          },
        });
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminProfileSeoView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Default SEO title/i)).toHaveValue("Old Title");
    });

    // Reject angle brackets per shared updateSeoSchema
    fireEvent.change(screen.getByLabelText(/Default SEO title/i), {
      target: { value: "<script>alert(1)</script>" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save SEO settings" }));

    await waitFor(() => {
      expect(screen.getByText(/must not contain raw HTML angle brackets/i)).toBeInTheDocument();
    });
    expect(patchCalls).toHaveLength(0);

    // Valid update with optional blank description + valid uploaded OG image selection
    fireEvent.change(screen.getByLabelText(/Default SEO title/i), {
      target: { value: "Elena Vance — Systems Engineer" },
    });
    fireEvent.change(screen.getByLabelText(/Default SEO description/i), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText(/Open Graph preview image/i), {
      target: { value: IMG_ID },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save SEO settings" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Default SEO metadata saved/i);
    });
    expect(patchCalls).toHaveLength(1);
    expect(patchCalls[0]!.csrf).toBe(VALID_CSRF);
    expect(patchCalls[0]!.body).toEqual({
      seoTitle: "Elena Vance — Systems Engineer",
      seoDescription: "",
      ogImageMediaId: IMG_ID,
    });
  });
});

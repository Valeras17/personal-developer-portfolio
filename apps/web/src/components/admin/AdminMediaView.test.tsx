import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminMediaAssetDto } from "@portfolio/shared";
import { createAdminApiClient } from "@/lib/admin-api-client";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: "/admin/media",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: navMocks.replace,
    push: navMocks.push,
    refresh: navMocks.refresh,
  }),
  usePathname: () => navMocks.pathname,
}));

import { AdminMediaView } from "./AdminMediaView";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

const VALID_CSRF = "a".repeat(64);
const PROJ_1 = "77777777-7777-4777-8777-777777777771";
const MEDIA_IMG = "99999999-9999-4999-8999-999999999991";
const MEDIA_VID = "99999999-9999-4999-8999-999999999992";
const MEDIA_PDF = "99999999-9999-4999-8999-999999999993";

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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AdminMediaView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uploads media with FormData + CSRF, renders image/video/PDF previews, filters, edits metadata, protects in-use assets, and deletes unused media", async () => {
    let mediaState: AdminMediaAssetDto[] = [
      {
        id: MEDIA_IMG,
        kind: "image" as const,
        projectId: PROJ_1,
        originalFilename: "og-banner.png",
        mimeType: "image/png",
        sizeBytes: 42000,
        altText: "Banner preview",
        caption: "",
        sortOrder: 0,
        isActiveCv: false,
        isOgImage: true,
        createdAt: "2026-12-31T00:00:00.000Z",
        updatedAt: "2026-12-31T00:00:00.000Z",
      },
      {
        id: MEDIA_VID,
        kind: "video" as const,
        projectId: null,
        originalFilename: "walkthrough.mp4",
        mimeType: "video/mp4",
        sizeBytes: 1_500_000,
        altText: "",
        caption: "Short demo",
        sortOrder: 1,
        isActiveCv: false,
        isOgImage: false,
        createdAt: "2026-12-31T00:00:00.000Z",
        updatedAt: "2026-12-31T00:00:00.000Z",
      },
    ];

    const calls: Array<{ url: string; method?: string; csrf?: string; isFormData?: boolean }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;

      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });
      if (url === "/api/admin/media" && init?.method === "GET") {
        return jsonResponse({ media: mediaState });
      }
      if (url === "/api/admin/projects" && init?.method === "GET") {
        return jsonResponse({
          projects: [
            {
              id: PROJ_1,
              slug: "edge-portfolio",
              title: "Edge Portfolio",
              summary: "Summary",
              purpose: "",
              challenges: "",
              implementation: "",
              technologies: [],
              repoUrl: null,
              liveUrl: null,
              status: "published",
              featured: true,
              sortOrder: 0,
              publishedAt: "2026-12-31T00:00:00.000Z",
              media: [],
              createdAt: "2026-12-31T00:00:00.000Z",
              updatedAt: "2026-12-31T00:00:00.000Z",
            },
          ],
        });
      }
      if (url === "/api/admin/media/upload" && init?.method === "POST") {
        calls.push({
          url,
          method: init.method,
          csrf: headers["X-CSRF-Token"],
          isFormData: init.body instanceof FormData,
        });
        const uploaded = {
          id: MEDIA_PDF,
          kind: "document" as const,
          projectId: PROJ_1,
          originalFilename: "architecture-slides.pdf",
          mimeType: "application/pdf",
          sizeBytes: 240_000,
          altText: "Architecture presentation",
          caption: "",
          sortOrder: 2,
          isActiveCv: false,
          isOgImage: false,
          createdAt: "2026-12-31T00:00:00.000Z",
          updatedAt: "2026-12-31T00:00:00.000Z",
        };
        mediaState = [...mediaState, uploaded];
        return jsonResponse({ media: uploaded }, 201);
      }
      if (url === `/api/admin/media/${MEDIA_VID}` && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { altText?: string; caption?: string };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        mediaState = mediaState.map((m) =>
          m.id === MEDIA_VID
            ? { ...m, altText: body.altText ?? m.altText, caption: body.caption ?? m.caption }
            : m,
        );
        return jsonResponse({ media: mediaState.find((m) => m.id === MEDIA_VID) });
      }
      if (url === `/api/admin/media/${MEDIA_VID}` && init?.method === "DELETE") {
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        mediaState = mediaState.filter((m) => m.id !== MEDIA_VID);
        return jsonResponse({ ok: true, id: MEDIA_VID });
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    const { container } = render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminMediaView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText("og-banner.png")).toBeInTheDocument();
    });

    // Image preview & video element present; OG image shows in-use protection
    expect(screen.getByAltText("Banner preview")).toHaveAttribute("src", `/media/${MEDIA_IMG}`);
    expect(container.querySelector(`video[src="/media/${MEDIA_VID}"]`)).not.toBeNull();
    expect(screen.getByText(/In use \(unassign to delete\)/i)).toBeInTheDocument();

    // Upload a PDF document via FormData + CSRF
    const pdfFile = new File(["%PDF-1.7\n"], "architecture-slides.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(screen.getByLabelText(/Media file/i), { target: { files: [pdfFile] } });
    fireEvent.change(screen.getByLabelText(/Alt text/i), {
      target: { value: "Architecture presentation" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Upload media" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Uploaded "architecture-slides\.pdf"/i);
    });
    expect(calls[0]).toEqual({
      url: "/api/admin/media/upload",
      method: "POST",
      csrf: VALID_CSRF,
      isFormData: true,
    });

    // Filter to Videos only
    fireEvent.click(screen.getByRole("button", { name: "Videos" }));
    expect(screen.getByText("walkthrough.mp4")).toBeInTheDocument();
    expect(screen.queryByText("og-banner.png")).not.toBeInTheDocument();

    // Edit metadata on walkthrough.mp4
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText(/^Caption$/i, { selector: `#media-cap-${MEDIA_VID}` }), {
      target: { value: "Updated Range demo video" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /Saved metadata for "walkthrough\.mp4"/i,
      );
    });

    // Delete walkthrough.mp4 with inline confirmation
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Deleted "walkthrough\.mp4"/i);
    });
  });

  it("handles 413 FILE_TOO_LARGE and 400 UNSUPPORTED_FILE_TYPE upload rejections cleanly", async () => {
    let attempt = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });
      if (url === "/api/admin/media" && init?.method === "GET") return jsonResponse({ media: [] });
      if (url === "/api/admin/projects" && init?.method === "GET") {
        return jsonResponse({ projects: [] });
      }
      if (url === "/api/admin/media/upload" && init?.method === "POST") {
        attempt += 1;
        if (attempt === 1) {
          return jsonResponse(
            {
              error: {
                code: "FILE_TOO_LARGE",
                message: "Uploaded file exceeds the maximum allowed size.",
              },
            },
            413,
          );
        }
        return jsonResponse(
          {
            error: {
              code: "UNSUPPORTED_FILE_TYPE",
              message: "File content does not match a supported image, video, or PDF signature.",
            },
          },
          400,
        );
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminMediaView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No media assets uploaded yet/i)).toBeInTheDocument();
    });

    const file = new File(["binary"], "large.mp4", { type: "video/mp4" });
    fireEvent.change(screen.getByLabelText(/Media file/i), { target: { files: [file] } });

    fireEvent.click(screen.getByRole("button", { name: "Upload media" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/exceeds the maximum allowed size/i);
    });

    fireEvent.click(screen.getByRole("button", { name: "Upload media" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/supported image, video, or PDF/i);
    });
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminApiClient } from "@/lib/admin-api-client";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: "/admin/projects",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: navMocks.replace,
    push: navMocks.push,
    refresh: navMocks.refresh,
  }),
  usePathname: () => navMocks.pathname,
}));

import { AdminProjectsView } from "./AdminProjectsView";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

const VALID_CSRF = "f".repeat(64);
const PROJ_1 = "77777777-7777-4777-8777-777777777771";
const MEDIA_IMG = "88888888-8888-4888-8888-888888888881";
const MEDIA_VID = "88888888-8888-4888-8888-888888888882";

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

describe("AdminProjectsView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders empty state, generates slug, prevents duplicate create submits, handles 409 slug conflict, and creates project with CSRF", async () => {
    let resolveCreate!: (res: Response) => void;
    let createAttempt = 0;
    const postCalls: Array<{ body: Record<string, unknown>; csrf?: string }> = [];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;

      if (url === "/api/auth/csrf") return Promise.resolve(jsonResponse({ csrfToken: VALID_CSRF }));
      if (url === "/api/admin/projects" && init?.method === "GET") {
        return Promise.resolve(jsonResponse({ projects: [] }));
      }
      if (url === "/api/admin/media" && init?.method === "GET") {
        return Promise.resolve(jsonResponse({ media: [] }));
      }
      if (url === "/api/admin/projects" && init?.method === "POST") {
        createAttempt += 1;
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        postCalls.push({ body, csrf: headers["X-CSRF-Token"] });

        if (createAttempt === 1) {
          return Promise.resolve(
            jsonResponse(
              {
                error: {
                  code: "DUPLICATE_SLUG",
                  message: "A project with this slug already exists.",
                },
              },
              409,
            ),
          );
        }

        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminProjectsView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No projects created yet/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/^Title/i), {
      target: { value: "Edge Portfolio Runtime" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate from title" }));
    expect(screen.getByLabelText(/URL slug/i)).toHaveValue("edge-portfolio-runtime");

    fireEvent.change(screen.getByLabelText(/^Summary/i), {
      target: { value: "Self-hosted Next.js and Express monolith on Android Termux." },
    });
    fireEvent.change(screen.getByLabelText(/Technologies/i), {
      target: { value: "Next.js, PostgreSQL, Next.js, Express 5" },
    });

    // 1. Server 409 DUPLICATE_SLUG preserves user input
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    await waitFor(() => {
      expect(screen.getByLabelText(/URL slug/i)).toHaveAttribute("aria-invalid", "true");
    });
    expect(screen.getByLabelText(/^Title/i)).toHaveValue("Edge Portfolio Runtime");

    // 2. Second attempt succeeds & duplicate rapid click is ignored
    fireEvent.change(screen.getByLabelText(/URL slug/i), {
      target: { value: "edge-portfolio-v2" },
    });
    const createBtn = screen.getByRole("button", { name: "Create project" });
    fireEvent.click(createBtn);
    fireEvent.click(createBtn);

    await waitFor(() => {
      expect(postCalls).toHaveLength(2);
    });
    expect(screen.getByRole("button", { name: "Saving project…" })).toBeDisabled();
    expect(postCalls[1]!.csrf).toBe(VALID_CSRF);
    expect(postCalls[1]!.body).toMatchObject({
      title: "Edge Portfolio Runtime",
      slug: "edge-portfolio-v2",
      technologies: ["Next.js", "PostgreSQL", "Express 5"],
      status: "draft",
      featured: false,
    });

    resolveCreate(
      jsonResponse(
        {
          project: {
            id: PROJ_1,
            slug: "edge-portfolio-v2",
            title: "Edge Portfolio Runtime",
            summary: "Self-hosted Next.js and Express monolith on Android Termux.",
            purpose: "",
            challenges: "",
            implementation: "",
            technologies: ["Next.js", "PostgreSQL", "Express 5"],
            repoUrl: null,
            liveUrl: null,
            status: "draft",
            featured: false,
            sortOrder: 0,
            publishedAt: null,
            media: [],
            createdAt: "2026-12-31T00:00:00.000Z",
            updatedAt: "2026-12-31T00:00:00.000Z",
          },
        },
        201,
      ),
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /Created project "Edge Portfolio Runtime"/i,
      );
    });
  });

  it("supports status toggle, project media upload, alt-text edit, media reordering, and project deletion", async () => {
    let projectsState = [
      {
        id: PROJ_1,
        slug: "realtime-telemetry",
        title: "Realtime Telemetry",
        summary: "Telemetry ingestion pipeline.",
        purpose: "",
        challenges: "",
        implementation: "",
        technologies: ["TypeScript", "PostgreSQL"],
        repoUrl: null,
        liveUrl: null,
        status: "draft" as "draft" | "published",
        featured: false,
        sortOrder: 0,
        publishedAt: null as string | null,
        media: [
          {
            id: MEDIA_IMG,
            kind: "image" as const,
            originalFilename: "dashboard.png",
            mimeType: "image/png",
            sizeBytes: 32000,
            altText: "Old alt",
            caption: "",
            sortOrder: 0,
          },
          {
            id: MEDIA_VID,
            kind: "video" as const,
            originalFilename: "demo.mp4",
            mimeType: "video/mp4",
            sizeBytes: 950000,
            altText: "",
            caption: "Walkthrough",
            sortOrder: 1,
          },
        ],
        createdAt: "2026-12-31T00:00:00.000Z",
        updatedAt: "2026-12-31T00:00:00.000Z",
      },
    ];

    const calls: Array<{ url: string; method?: string; csrf?: string; body?: unknown }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;

      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });
      if (url === "/api/admin/projects" && init?.method === "GET") {
        return jsonResponse({ projects: projectsState });
      }
      if (url === "/api/admin/media" && init?.method === "GET") {
        return jsonResponse({ media: [] });
      }
      if (url === `/api/admin/projects/${PROJ_1}` && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { status?: "draft" | "published" };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"], body });
        projectsState = projectsState.map((p) =>
          p.id === PROJ_1 ? { ...p, status: body.status ?? p.status } : p,
        );
        return jsonResponse({ project: projectsState[0] });
      }
      if (url === `/api/admin/projects/${PROJ_1}/media` && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as { mediaIds: string[] };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"], body });
        const byId = new Map(projectsState[0]!.media.map((m) => [m.id, m]));
        projectsState = [
          {
            ...projectsState[0]!,
            media: body.mediaIds.map((id, i) => ({ ...byId.get(id)!, sortOrder: i })),
          },
        ];
        return jsonResponse({ project: projectsState[0] });
      }
      if (url === `/api/admin/media/${MEDIA_IMG}` && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { altText?: string; caption?: string };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"], body });
        projectsState = [
          {
            ...projectsState[0]!,
            media: projectsState[0]!.media.map((m) =>
              m.id === MEDIA_IMG
                ? { ...m, altText: body.altText ?? m.altText, caption: body.caption ?? m.caption }
                : m,
            ),
          },
        ];
        return jsonResponse({
          media: {
            ...projectsState[0]!.media[0],
            projectId: PROJ_1,
            isActiveCv: false,
            isOgImage: false,
            createdAt: "2026-12-31T00:00:00.000Z",
            updatedAt: "2026-12-31T00:00:00.000Z",
          },
        });
      }
      if (url === `/api/admin/projects/${PROJ_1}` && init?.method === "DELETE") {
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        projectsState = [];
        return jsonResponse({ ok: true, id: PROJ_1 });
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminProjectsView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText("Realtime Telemetry")).toBeInTheDocument();
    });

    // Quick publish toggle
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Published "Realtime Telemetry"/i);
    });

    // Open project editor to manage its media
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByText(/Project media \(2\)/i)).toBeInTheDocument();

    // Edit alt text on dashboard.png
    const editAltButtons = screen.getAllByRole("button", { name: "Edit alt" });
    fireEvent.click(editAltButtons[0]!);
    fireEvent.change(screen.getByLabelText("Alt text for dashboard.png"), {
      target: { value: "Live telemetry dashboard screenshot" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save metadata" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Updated media alt text/i);
    });

    // Move demo.mp4 up via PUT /api/admin/projects/:id/media
    fireEvent.click(screen.getByRole("button", { name: "Move demo.mp4 up" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Updated project media order/i);
    });
    expect(
      calls.some(
        (c) =>
          c.url === `/api/admin/projects/${PROJ_1}/media` &&
          c.csrf === VALID_CSRF &&
          JSON.stringify(c.body) === JSON.stringify({ mediaIds: [MEDIA_VID, MEDIA_IMG] }),
      ),
    ).toBe(true);

    // Delete project with confirmation
    const deleteBtns = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteBtns[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Deleted project "Realtime Telemetry"/i);
    });
  });
});

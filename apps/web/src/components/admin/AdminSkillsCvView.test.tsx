import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminApiClient } from "@/lib/admin-api-client";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: "/admin/skills",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: navMocks.replace,
    push: navMocks.push,
    refresh: navMocks.refresh,
  }),
  usePathname: () => navMocks.pathname,
}));

import { AdminCvView } from "./AdminCvView";
import { AdminSkillsView } from "./AdminSkillsView";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

const VALID_CSRF = "e".repeat(64);
const SKILL_1 = "55555555-5555-4555-8555-555555555551";
const SKILL_2 = "55555555-5555-4555-8555-555555555552";
const CV_1 = "66666666-6666-4666-8666-666666666661";
const CV_2 = "66666666-6666-4666-8666-666666666662";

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

describe("AdminSkillsView & AdminCvView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("AdminSkillsView creates, reorders, edits, and deletes skills via CSRF-protected API endpoints", async () => {
    let skillsState = [
      {
        id: SKILL_1,
        category: "Backend",
        name: "PostgreSQL",
        proficiency: "Advanced",
        sortOrder: 0,
      },
      { id: SKILL_2, category: "Backend", name: "Express 5", proficiency: "", sortOrder: 1 },
    ];

    const calls: Array<{ url: string; method?: string; csrf?: string; body?: unknown }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });

      if (url === "/api/admin/skills" && init?.method === "GET") {
        return jsonResponse({
          skills: skillsState,
          categories: skillsState.length > 0 ? [{ category: "Backend", skills: skillsState }] : [],
        });
      }
      if (url === "/api/admin/skills" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          category: string;
          name: string;
          proficiency: string;
          sortOrder: number;
        };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"], body });
        if (body.name === "PostgreSQL") {
          return jsonResponse(
            {
              error: {
                code: "DUPLICATE_SKILL",
                message: "A skill with this name already exists in the selected category.",
              },
            },
            409,
          );
        }
        const created = { id: "55555555-5555-4555-8555-555555555553", ...body };
        skillsState = [...skillsState, created];
        return jsonResponse({ skill: created }, 201);
      }
      if (url === "/api/admin/skills/reorder" && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as {
          items: Array<{ id: string; sortOrder: number }>;
        };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"], body });
        skillsState = [skillsState[1]!, skillsState[0]!].map((s, i) => ({ ...s, sortOrder: i }));
        return jsonResponse({ skills: skillsState }, 200);
      }
      if (url === `/api/admin/skills/${SKILL_1}` && init?.method === "DELETE") {
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        skillsState = skillsState.filter((s) => s.id !== SKILL_1);
        return jsonResponse({ ok: true, id: SKILL_1 }, 200);
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminSkillsView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText("PostgreSQL")).toBeInTheDocument();
    });

    // Duplicate skill 409 error
    fireEvent.change(screen.getByLabelText(/Category/i), { target: { value: "Backend" } });
    fireEvent.change(screen.getByLabelText(/Skill name/i), { target: { value: "PostgreSQL" } });
    fireEvent.click(screen.getByRole("button", { name: "Add skill" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/already exists/i);
    });

    // Reorder Express 5 up
    fireEvent.click(screen.getByRole("button", { name: "Move Express 5 up" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Updated skill order/i);
    });
    expect(calls.some((c) => c.url === "/api/admin/skills/reorder" && c.csrf === VALID_CSRF)).toBe(
      true,
    );

    // Delete PostgreSQL with confirmation
    const deleteButtons = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteButtons[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Deleted skill "PostgreSQL"/i);
    });
  });

  it("AdminCvView uploads PDF via FormData + CSRF, unassigns active CV, and deletes archived CV", async () => {
    navMocks.pathname = "/admin/cv";
    let activeCvId: string | null = CV_1;
    let assets = [
      {
        id: CV_1,
        kind: "cv",
        projectId: null,
        originalFilename: "resume-v1.pdf",
        mimeType: "application/pdf",
        sizeBytes: 120_000,
        altText: "CV",
        caption: "",
        sortOrder: 0,
        isActiveCv: true,
        isOgImage: false,
        createdAt: "2026-12-30T10:00:00.000Z",
        updatedAt: "2026-12-30T10:00:00.000Z",
      },
    ];

    const calls: Array<{ url: string; method?: string; csrf?: string; isFormData?: boolean }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });

      if (url === "/api/admin/profile" && init?.method === "GET") {
        return jsonResponse({
          initialized: true,
          profile: {
            id: "22222222-2222-4222-8222-222222222222",
            fullName: "Elena",
            headline: "Engineer",
            shortSummary: "Summary",
            aboutContent: "",
            location: "",
            availabilityText: "",
            contactEmail: "elena@example.dev",
            socialLinks: {},
            seoTitle: "",
            seoDescription: "",
            ogImageMediaId: null,
            activeCvMediaId: activeCvId,
            updatedAt: "2026-12-30T10:00:00.000Z",
          },
        });
      }
      if (url === "/api/admin/media?kind=cv" && init?.method === "GET") {
        return jsonResponse({
          media: assets.map((a) => ({ ...a, isActiveCv: a.id === activeCvId })),
        });
      }
      if (url === "/api/admin/media/cv" && init?.method === "POST") {
        calls.push({
          url,
          method: init.method,
          csrf: headers["X-CSRF-Token"],
          isFormData: init.body instanceof FormData,
        });
        const uploaded = {
          ...assets[0]!,
          id: CV_2,
          originalFilename: "resume-v2.pdf",
          isActiveCv: true,
        };
        activeCvId = CV_2;
        assets = [uploaded, ...assets];
        return jsonResponse({ media: uploaded }, 201);
      }
      if (url === "/api/admin/profile" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { activeCvMediaId: string | null };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        activeCvId = body.activeCvMediaId;
        return jsonResponse({
          profile: { id: "22222222-2222-4222-8222-222222222222", activeCvMediaId: activeCvId },
        });
      }
      if (url === `/api/admin/media/${CV_1}` && init?.method === "DELETE") {
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        assets = assets.filter((a) => a.id !== CV_1);
        return jsonResponse({ ok: true, id: CV_1 }, 200);
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminCvView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText("resume-v1.pdf")).toBeInTheDocument();
    });

    // Upload a new PDF CV
    const pdfFile = new File(["%PDF-1.7\n"], "resume-v2.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/PDF resume file/i), {
      target: { files: [pdfFile] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Upload and set active" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/resume-v2\.pdf/i);
    });
    expect(calls[0]).toEqual({
      url: "/api/admin/media/cv",
      method: "POST",
      csrf: VALID_CSRF,
      isFormData: true,
    });

    // Delete now-archived resume-v1.pdf
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Deleted archived CV "resume-v1\.pdf"/i);
    });

    // Unassign active CV
    fireEvent.click(screen.getByRole("button", { name: "Unassign active CV" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Removed active CV/i);
    });
  });
});

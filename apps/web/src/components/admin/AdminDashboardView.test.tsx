import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminApiClient } from "@/lib/admin-api-client";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: "/admin",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: navMocks.replace,
    push: navMocks.push,
    refresh: navMocks.refresh,
  }),
  usePathname: () => navMocks.pathname,
}));

import { AdminDashboardView } from "./AdminDashboardView";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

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

describe("AdminDashboardView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders live portfolio counts from backend APIs without exposing private contact contents", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/admin/profile") {
        return jsonResponse({
          initialized: true,
          profile: {
            id: "22222222-2222-4222-8222-222222222222",
            fullName: "Elena Vance",
            headline: "Full-Stack Engineer",
            shortSummary: "Building resilient web systems.",
            aboutContent: "Detailed biography.",
            location: "Tallinn",
            availabilityText: "Open to roles",
            contactEmail: "elena@example.dev",
            socialLinks: {},
            seoTitle: "Elena Vance",
            seoDescription: "Portfolio",
            ogImageMediaId: null,
            activeCvMediaId: "33333333-3333-4333-8333-333333333333",
            updatedAt: "2026-12-30T18:00:00.000Z",
          },
        });
      }
      if (url === "/api/admin/projects") {
        return jsonResponse({
          projects: [
            { id: "p1", status: "published", featured: true },
            { id: "p2", status: "published", featured: false },
            { id: "p3", status: "draft", featured: false },
          ],
        });
      }
      if (url === "/api/admin/skills") {
        return jsonResponse({
          skills: [
            {
              id: "s1",
              category: "Backend",
              name: "PostgreSQL",
              proficiency: "Advanced",
              sortOrder: 0,
            },
            { id: "s2", category: "Frontend", name: "Next.js", proficiency: "", sortOrder: 0 },
          ],
          categories: [
            { category: "Backend", skills: [] },
            { category: "Frontend", skills: [] },
          ],
        });
      }
      if (url === "/api/admin/contact?limit=1") {
        return jsonResponse({
          messages: [
            {
              id: "m1",
              name: "Private Recruiter Name",
              email: "secret-recruiter@corp.example",
              subject: "Confidential Offer",
              message: "Private message body must not render on dashboard",
              isRead: false,
              readAt: null,
              createdAt: "2026-12-30T18:00:00.000Z",
            },
          ],
          pagination: { page: 1, limit: 1, total: 5, totalPages: 5 },
          unreadCount: 2,
        });
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminDashboardView />
      </AdminWorkspaceShell>,
    );

    expect(screen.getByRole("status")).toHaveTextContent(/Loading portfolio overview/i);

    await waitFor(() => {
      expect(screen.getByText("Configured")).toBeInTheDocument();
    });

    expect(
      screen.getByRole("heading", { level: 1, name: /Welcome back, valera_owner/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("2 published")).toBeInTheDocument();
    expect(screen.getByText(/1 draft · 1 featured \(3 total\)/i)).toBeInTheDocument();
    expect(screen.getByText("Across 2 categories.")).toBeInTheDocument();
    expect(screen.getByText("2 unread")).toBeInTheDocument();
    expect(screen.getByText(/5 total inquiry submissions/i)).toBeInTheDocument();

    // Private contact submission contents must NEVER be exposed on the dashboard
    expect(screen.queryByText(/Private Recruiter Name/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/secret-recruiter@corp\.example/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Confidential Offer/i)).not.toBeInTheDocument();
  });

  it("renders useful empty states when profile is uninitialized and projects/skills/messages are zero", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/admin/profile") return jsonResponse({ initialized: false, profile: null });
      if (url === "/api/admin/projects") return jsonResponse({ projects: [] });
      if (url === "/api/admin/skills") return jsonResponse({ skills: [], categories: [] });
      if (url === "/api/admin/contact?limit=1") {
        return jsonResponse({
          messages: [],
          pagination: { page: 1, limit: 1, total: 0, totalPages: 0 },
          unreadCount: 0,
        });
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminDashboardView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText("Portfolio profile not initialized yet")).toBeInTheDocument();
    });

    expect(screen.getByText("Not initialized")).toBeInTheDocument();
    expect(screen.getByText("Not uploaded")).toBeInTheDocument();
    expect(screen.getByText("No skills added yet.")).toBeInTheDocument();
    expect(screen.getByText("No projects created yet.")).toBeInTheDocument();
    expect(screen.getByText("No visitor messages received yet.")).toBeInTheDocument();
  });

  it("handles partial API failure gracefully and allows retrying", async () => {
    let failProjects = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/admin/profile") return jsonResponse({ initialized: false, profile: null });
      if (url === "/api/admin/skills") return jsonResponse({ skills: [], categories: [] });
      if (url === "/api/admin/projects") {
        if (failProjects) return jsonResponse({ error: { code: "INTERNAL_SERVER_ERROR" } }, 500);
        return jsonResponse({ projects: [{ id: "p1", status: "published", featured: true }] });
      }
      if (url === "/api/admin/contact?limit=1") {
        return jsonResponse({
          messages: [],
          pagination: { page: 1, limit: 1, total: 0, totalPages: 0 },
          unreadCount: 0,
        });
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminDashboardView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Some overview sections could not be loaded/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Unavailable right now.")).toBeInTheDocument();
    expect(screen.getByText("No skills added yet.")).toBeInTheDocument();

    failProjects = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByText("1 published")).toBeInTheDocument();
    });
  });

  it("redirects to /admin/login?reason=session_expired when dashboard API returns 401", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: { code: "UNAUTHORIZED", message: "Authentication required." } }, 401),
    );

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminDashboardView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(navMocks.replace).toHaveBeenCalledWith("/admin/login?reason=session_expired");
    });
  });
});

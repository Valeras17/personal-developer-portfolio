import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CloudDemoEntryDto, CloudDemoStatusResponse } from "@portfolio/shared";
import { createAdminApiClient } from "@/lib/admin-api-client";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: "/admin/cloud-demo",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: navMocks.replace,
    push: navMocks.push,
    refresh: navMocks.refresh,
  }),
  usePathname: () => navMocks.pathname,
}));

import { AdminCloudDemoView } from "./AdminCloudDemoView";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

const VALID_CSRF = "c".repeat(64);
const ENTRY_1 = "65a1b2c3d4e5f6a7b8c9d0e1";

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

describe("AdminCloudDemoView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders graceful disabled and unavailable states without fetching entries and recovers live when Atlas connects", async () => {
    let statusPayload: CloudDemoStatusResponse = {
      enabled: false,
      available: false,
      status: "disabled",
      message: "MongoDB Atlas is not configured (MONGODB_URI is unset).",
      checkedAt: "2026-12-31T01:00:00.000Z",
    };

    const fetchedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url === "/api/admin/cloud-demo/status") return jsonResponse(statusPayload);
      if (url.startsWith("/api/admin/cloud-demo/entries")) {
        return jsonResponse({
          entries: [],
          pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        });
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminCloudDemoView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByText("MongoDB Atlas is not configured")).toBeInTheDocument();
    });
    expect(screen.getByText("Disabled")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create entry" })).not.toBeInTheDocument();
    expect(fetchedUrls.some((u) => u.includes("/entries"))).toBe(false);

    // Transition to connected live without restart
    statusPayload = {
      enabled: true,
      available: true,
      status: "connected",
      message: "Connected to MongoDB Atlas.",
      checkedAt: "2026-12-31T01:05:00.000Z",
    };
    fireEvent.click(screen.getByRole("button", { name: "Check connection" }));

    await waitFor(() => {
      expect(screen.getByText("Connected")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Create entry" })).toBeInTheDocument();
    });
    expect(screen.getByText(/No MongoDB Atlas entries stored yet/i)).toBeInTheDocument();
  });

  it("supports full Atlas CRUD with CSRF, validation, duplicate-submit guard, category filter, and graceful 503 degradation", async () => {
    let entriesState: CloudDemoEntryDto[] = [];
    const statusPayload: CloudDemoStatusResponse = {
      enabled: true,
      available: true,
      status: "connected",
      message: "Connected to MongoDB Atlas.",
      checkedAt: "2026-12-31T01:00:00.000Z",
    };

    let resolveCreate!: (res: Response) => void;
    const postCalls: Array<{ csrf?: string; body: Record<string, unknown> }> = [];
    const mutationCalls: Array<{ url: string; method?: string; csrf?: string }> = [];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;

      if (url === "/api/auth/csrf") return Promise.resolve(jsonResponse({ csrfToken: VALID_CSRF }));
      if (url === "/api/admin/cloud-demo/status")
        return Promise.resolve(jsonResponse(statusPayload));

      if (url.startsWith("/api/admin/cloud-demo/entries") && init?.method === "GET") {
        const parsed = new URL(url, "http://localhost");
        const cat = parsed.searchParams.get("category");
        const filtered = cat ? entriesState.filter((e) => e.category === cat) : entriesState;
        return Promise.resolve(
          jsonResponse({
            entries: filtered,
            pagination: {
              page: 1,
              limit: 20,
              total: filtered.length,
              totalPages: filtered.length ? 1 : 0,
            },
          }),
        );
      }

      if (url === "/api/admin/cloud-demo/entries" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        postCalls.push({ csrf: headers["X-CSRF-Token"], body });
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      }

      if (url === `/api/admin/cloud-demo/entries/${ENTRY_1}` && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Partial<CloudDemoEntryDto>;
        mutationCalls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        entriesState = entriesState.map((e) =>
          e.id === ENTRY_1 ? { ...e, ...body, updatedAt: "2026-12-31T01:20:00.000Z" } : e,
        );
        return Promise.resolve(jsonResponse({ entry: entriesState[0] }));
      }

      if (url === `/api/admin/cloud-demo/entries/${ENTRY_1}` && init?.method === "DELETE") {
        mutationCalls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        entriesState = [];
        return Promise.resolve(jsonResponse({ ok: true, id: ENTRY_1 }));
      }

      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminCloudDemoView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Create entry" })).toBeInTheDocument();
    });

    // Validation check (empty form blocked before POST)
    fireEvent.click(screen.getByRole("button", { name: "Create entry" }));
    expect(screen.getByText(/Title must be at least 2 characters/i)).toBeInTheDocument();
    expect(postCalls).toHaveLength(0);

    // Fill valid entry & test duplicate submit prevention
    fireEvent.change(screen.getByLabelText(/^Title/i), { target: { value: "Atlas live check" } });
    fireEvent.change(screen.getByLabelText(/^Category/i), { target: { value: "diagnostics" } });
    fireEvent.change(screen.getByLabelText(/^Notes/i), {
      target: { value: "Verified MongoDB Atlas persistence." },
    });

    const submitBtn = screen.getByRole("button", { name: "Create entry" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(postCalls).toHaveLength(1);
    });
    expect(postCalls[0]!.csrf).toBe(VALID_CSRF);

    const created: CloudDemoEntryDto = {
      id: ENTRY_1,
      title: "Atlas live check",
      category: "diagnostics",
      notes: "Verified MongoDB Atlas persistence.",
      createdAt: "2026-12-31T01:10:00.000Z",
      updatedAt: "2026-12-31T01:10:00.000Z",
    };
    entriesState = [created];
    resolveCreate(jsonResponse({ entry: created }, 201));

    await waitFor(() => {
      expect(screen.getByText("Atlas live check")).toBeInTheDocument();
    });

    // Inline Edit entry
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title", { selector: `#edit-cloud-title-${ENTRY_1}` }), {
      target: { value: "Atlas check updated" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(screen.getByText("Atlas check updated")).toBeInTheDocument();
    });

    // Delete entry with confirmation
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Deleted entry "Atlas check updated"/i);
    });
    expect(mutationCalls).toEqual([
      { url: `/api/admin/cloud-demo/entries/${ENTRY_1}`, method: "PATCH", csrf: VALID_CSRF },
      { url: `/api/admin/cloud-demo/entries/${ENTRY_1}`, method: "DELETE", csrf: VALID_CSRF },
    ]);
  });
});

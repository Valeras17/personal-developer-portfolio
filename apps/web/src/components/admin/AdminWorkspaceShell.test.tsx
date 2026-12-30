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

import { useAdminAuth } from "./AdminAuthContext";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

const VALID_CSRF = "c".repeat(64);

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

function ProtectedProbeChild() {
  const { client } = useAdminAuth();
  return (
    <div>
      <h1>Secret Admin Workspace Content</h1>
      <button type="button" onClick={() => void client.get("/api/admin/projects")}>
        Load projects
      </button>
    </div>
  );
}

describe("AdminWorkspaceShell & AdminAuthProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navMocks.pathname = "/admin";
  });

  it("shows loading state while verifying session, hides protected content, and renders workspace once authenticated", async () => {
    let resolveMe!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveMe = resolve;
        }),
    );

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell client={client}>
        <ProtectedProbeChild />
      </AdminWorkspaceShell>,
    );

    // Loading state must NOT flash protected content or sidebar
    expect(screen.getByRole("status")).toHaveTextContent(/Verifying admin session/i);
    expect(screen.queryByText("Secret Admin Workspace Content")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();

    resolveMe(jsonResponse(SAMPLE_SESSION, 200));

    await waitFor(() => {
      expect(screen.getByText("Secret Admin Workspace Content")).toBeInTheDocument();
    });
    expect(screen.getByRole("navigation", { name: "Admin workspace" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("valera_owner")).toBeInTheDocument();
    expect(navMocks.replace).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated visitors to /admin/login without flashing protected content", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ error: { code: "UNAUTHORIZED", message: "Authentication required." } }, 401),
      );
    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    render(
      <AdminWorkspaceShell client={client}>
        <ProtectedProbeChild />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(navMocks.replace).toHaveBeenCalledWith("/admin/login?reason=session_expired");
    });

    expect(screen.queryByText("Secret Admin Workspace Content")).not.toBeInTheDocument();
  });

  it("clears auth state, hides protected content, and redirects once without loops when a session expires mid-use (401)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: { code: "UNAUTHORIZED", message: "Authentication required." } }, 401),
    );
    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <ProtectedProbeChild />
      </AdminWorkspaceShell>,
    );

    expect(screen.getByText("Secret Admin Workspace Content")).toBeInTheDocument();

    // Trigger two concurrent 401 responses to confirm single guarded redirect (no loop)
    fireEvent.click(screen.getByRole("button", { name: "Load projects" }));
    void client.get("/api/admin/skills");

    await waitFor(() => {
      expect(navMocks.replace).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Secret Admin Workspace Content")).not.toBeInTheDocument();
    });
    expect(navMocks.replace).toHaveBeenCalledWith("/admin/login?reason=session_expired");
  });

  it("invalidates backend session via CSRF-protected logout and redirects on success", async () => {
    const calls: Array<{ url: string; method?: string; csrf?: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, method: init?.method, csrf: headers["X-CSRF-Token"] });

      if (url === "/api/auth/csrf") {
        return jsonResponse({ csrfToken: VALID_CSRF }, 200);
      }
      if (url === "/api/auth/logout" && init?.method === "POST") {
        return jsonResponse({ ok: true }, 200);
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <ProtectedProbeChild />
      </AdminWorkspaceShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(navMocks.replace).toHaveBeenCalledWith("/admin/login");
      expect(screen.queryByText("Secret Admin Workspace Content")).not.toBeInTheDocument();
    });

    expect(calls).toEqual([
      { url: "/api/auth/csrf", method: "GET", csrf: undefined },
      { url: "/api/auth/logout", method: "POST", csrf: VALID_CSRF },
    ]);
  });

  it("does not claim logout succeeded or redirect when backend logout fails due to network or server error", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/csrf") {
        return jsonResponse({ csrfToken: VALID_CSRF }, 200);
      }
      if (url === "/api/auth/logout") {
        throw new Error("Network disconnected");
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <ProtectedProbeChild />
      </AdminWorkspaceShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Unable to complete sign-out on the server/i,
      );
    });

    // User remains in workspace so we never falsely claim session invalidation succeeded
    expect(navMocks.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Secret Admin Workspace Content")).toBeInTheDocument();
  });
});

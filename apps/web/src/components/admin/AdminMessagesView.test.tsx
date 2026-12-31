import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContactMessageDto } from "@portfolio/shared";
import { createAdminApiClient } from "@/lib/admin-api-client";

const navMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: "/admin/messages",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: navMocks.replace,
    push: navMocks.push,
    refresh: navMocks.refresh,
  }),
  usePathname: () => navMocks.pathname,
}));

import { AdminMessagesView } from "./AdminMessagesView";
import { AdminWorkspaceShell } from "./AdminWorkspaceShell";

const VALID_CSRF = "b".repeat(64);
const MSG_1 = "11111111-1111-4111-8111-111111111101";
const MSG_2 = "11111111-1111-4111-8111-111111111102";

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

describe("AdminMessagesView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads inbox, filters by unread/read, toggles read state and deletes messages via CSRF-protected endpoints", async () => {
    let messagesState: ContactMessageDto[] = [
      {
        id: MSG_1,
        name: "Jordan Recruiter",
        email: "jordan@company.example",
        subject: "Backend Engineer Role",
        message: "Hello! Would love to discuss <script>alert(1)</script> safely.",
        isRead: false,
        readAt: null,
        createdAt: "2026-12-31T01:00:00.000Z",
      },
      {
        id: MSG_2,
        name: "Sam Peer",
        email: "sam@dev.example",
        subject: "Architecture question",
        message: "Great writeup on Termux PostgreSQL.",
        isRead: true,
        readAt: "2026-12-31T01:10:00.000Z",
        createdAt: "2026-12-30T23:00:00.000Z",
      },
    ];

    const calls: Array<{ url: string; method?: string; csrf?: string; body?: unknown }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;

      if (url === "/api/auth/csrf") return jsonResponse({ csrfToken: VALID_CSRF });

      if (url.startsWith("/api/admin/contact") && init?.method === "GET") {
        const parsedUrl = new URL(url, "http://localhost");
        const isReadParam = parsedUrl.searchParams.get("isRead");
        const filtered =
          isReadParam === "false"
            ? messagesState.filter((m) => !m.isRead)
            : isReadParam === "true"
              ? messagesState.filter((m) => m.isRead)
              : messagesState;
        const unreadCount = messagesState.filter((m) => !m.isRead).length;
        return jsonResponse({
          messages: filtered,
          pagination: {
            page: 1,
            limit: 20,
            total: filtered.length,
            totalPages: filtered.length ? 1 : 0,
          },
          unreadCount,
        });
      }

      if (url === `/api/admin/contact/${MSG_1}` && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { isRead: boolean };
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"], body });
        messagesState = messagesState.map((m) =>
          m.id === MSG_1
            ? { ...m, isRead: body.isRead, readAt: body.isRead ? "2026-12-31T01:30:00.000Z" : null }
            : m,
        );
        return jsonResponse({ message: messagesState.find((m) => m.id === MSG_1) });
      }

      if (url === `/api/admin/contact/${MSG_1}` && init?.method === "DELETE") {
        calls.push({ url, method: init.method, csrf: headers["X-CSRF-Token"] });
        messagesState = messagesState.filter((m) => m.id !== MSG_1);
        return jsonResponse({ ok: true, id: MSG_1 });
      }

      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    const { container } = render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminMessagesView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 2, name: "Backend Engineer Role" }),
      ).toBeInTheDocument();
    });

    // Safe text rendering: script tag rendered as literal text, never executed as DOM script
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByRole("link", { name: "jordan@company.example" })).toHaveAttribute(
      "href",
      "mailto:jordan@company.example",
    );

    // Filter to Unread only
    fireEvent.click(screen.getByRole("button", { name: /Unread \(1\)/i }));
    await waitFor(() => {
      expect(screen.queryByText("Architecture question")).not.toBeInTheDocument();
    });

    // Mark MSG_1 as read via CSRF-protected PATCH
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => {
      expect(screen.getByText("No unread messages")).toBeInTheDocument();
    });
    expect(calls[0]).toEqual({
      url: `/api/admin/contact/${MSG_1}`,
      method: "PATCH",
      csrf: VALID_CSRF,
      body: { isRead: true },
    });

    // Switch back to All and delete MSG_1 with inline confirmation
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 2, name: "Backend Engineer Role" }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete message" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /Deleted message "Backend Engineer Role"/i,
      );
    });
    expect(calls[1]).toEqual({
      url: `/api/admin/contact/${MSG_1}`,
      method: "DELETE",
      csrf: VALID_CSRF,
    });
  });

  it("handles empty inbox, network failure with retry, and 401 session expiration", async () => {
    let phase: "error" | "empty" | "expired" = "error";
    const fetchMock = vi.fn(async () => {
      if (phase === "error") throw new Error("Network down");
      if (phase === "expired") {
        return jsonResponse(
          { error: { code: "UNAUTHORIZED", message: "Authentication required." } },
          401,
        );
      }
      return jsonResponse({
        messages: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        unreadCount: 0,
      });
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(
      <AdminWorkspaceShell initialSession={SAMPLE_SESSION} client={client}>
        <AdminMessagesView />
      </AdminWorkspaceShell>,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Unable to reach the server/i);
    });

    phase = "empty";
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText("No contact messages yet")).toBeInTheDocument();
    });

    phase = "expired";
    fireEvent.click(screen.getByRole("button", { name: "Refresh inbox" }));
    await waitFor(() => {
      expect(navMocks.replace).toHaveBeenCalledWith("/admin/login?reason=session_expired");
    });
  });
});

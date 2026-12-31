import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as AdminAuthServerModule from "@/lib/admin-auth-server";
import type { ServerAdminSessionResult } from "@/lib/admin-auth-server";

const REDIRECT_ERROR = (url: string) => Object.assign(new Error(`NEXT_REDIRECT:${url}`), { url });

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string): never => {
    throw REDIRECT_ERROR(url);
  }),
  cookies: vi.fn(),
  getCachedServerAdminSession: vi.fn<() => Promise<ServerAdminSessionResult>>(),
  requireServerAdminSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin",
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

vi.mock("@/lib/admin-auth-server", async (importOriginal) => {
  const actual = await importOriginal<typeof AdminAuthServerModule>();
  return {
    ...actual,
    getCachedServerAdminSession: mocks.getCachedServerAdminSession,
    requireServerAdminSession: mocks.requireServerAdminSession,
  };
});

import { getServerAdminSession } from "@/lib/admin-auth-server";
import AdminLoginPage from "./login/page";
import AdminWorkspaceLayout from "./(workspace)/layout";
import AdminOverviewPage from "./(workspace)/page";
import AdminProfilePage from "./(workspace)/profile/page";
import AdminSkillsPage from "./(workspace)/skills/page";
import AdminCvPage from "./(workspace)/cv/page";
import AdminProjectsPage from "./(workspace)/projects/page";
import AdminMediaPage from "./(workspace)/media/page";
import AdminMessagesPage from "./(workspace)/messages/page";
import AdminCloudDemoPage from "./(workspace)/cloud-demo/page";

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

describe("Admin Server Session Verification & SSR Route Protection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getServerAdminSession returns unauthenticated without calling API when request has no cookies", async () => {
    const fetchMock = vi.fn();
    const res = await getServerAdminSession({
      cookieHeader: "",
      fetchImpl: fetchMock as unknown as typeof fetch,
      baseUrl: "http://127.0.0.1:4000",
    });

    expect(res).toEqual({ status: "unauthenticated" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("getServerAdminSession forwards Cookie header to /api/auth/me and fails closed on 401/500/network", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(SAMPLE_SESSION), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "UNAUTHORIZED" } }), { status: 401 }),
      )
      .mockResolvedValueOnce(new Response("error", { status: 503 }))
      .mockRejectedValueOnce(new Error("connect ECONNREFUSED"));

    const ok = await getServerAdminSession({
      cookieHeader: "portfolio_session=abc",
      fetchImpl: fetchMock as unknown as typeof fetch,
      baseUrl: "http://127.0.0.1:4000",
    });
    expect(ok).toEqual({ status: "authenticated", session: SAMPLE_SESSION });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://127.0.0.1:4000/api/auth/me");
    expect((fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>).Cookie).toBe(
      "portfolio_session=abc",
    );

    const unauth = await getServerAdminSession({
      cookieHeader: "portfolio_session=expired",
      fetchImpl: fetchMock as unknown as typeof fetch,
      baseUrl: "http://127.0.0.1:4000",
    });
    expect(unauth).toEqual({ status: "unauthenticated" });

    const unavailable = await getServerAdminSession({
      cookieHeader: "portfolio_session=abc",
      fetchImpl: fetchMock as unknown as typeof fetch,
      baseUrl: "http://127.0.0.1:4000",
    });
    expect(unavailable).toEqual({ status: "unavailable" });

    const networkFail = await getServerAdminSession({
      cookieHeader: "portfolio_session=abc",
      fetchImpl: fetchMock as unknown as typeof fetch,
      baseUrl: "http://127.0.0.1:4000",
    });
    expect(networkFail).toEqual({ status: "unavailable" });
  });

  it("AdminLoginPage redirects authenticated users directly to /admin on the server", async () => {
    mocks.getCachedServerAdminSession.mockResolvedValue({
      status: "authenticated",
      session: SAMPLE_SESSION,
    });

    await expect(AdminLoginPage({})).rejects.toThrow("NEXT_REDIRECT:/admin");
    expect(mocks.redirect).toHaveBeenCalledWith("/admin");
  });

  it("AdminLoginPage renders sign-in page and session-expired notice when unauthenticated", async () => {
    mocks.getCachedServerAdminSession.mockResolvedValue({ status: "unauthenticated" });

    render(await AdminLoginPage({ searchParams: Promise.resolve({ reason: "session_expired" }) }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Administrator sign in" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Your session has expired/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Username or email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
  });

  it("AdminWorkspaceLayout and all protected admin pages redirect unauthenticated requests before rendering", async () => {
    mocks.requireServerAdminSession.mockImplementation(() => {
      mocks.redirect("/admin/login");
    });

    await expect(AdminWorkspaceLayout({ children: <div>Protected</div> })).rejects.toThrow(
      "NEXT_REDIRECT:/admin/login",
    );
    await expect(AdminOverviewPage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    await expect(AdminProfilePage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    await expect(AdminSkillsPage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    await expect(AdminCvPage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    await expect(AdminProjectsPage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    await expect(AdminMediaPage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    await expect(AdminMessagesPage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    await expect(AdminCloudDemoPage()).rejects.toThrow("NEXT_REDIRECT:/admin/login");
    expect(mocks.redirect).toHaveBeenCalledWith("/admin/login");
  });

  it("AdminOverviewPage enforces server session verification before rendering dashboard", async () => {
    mocks.requireServerAdminSession.mockResolvedValue(SAMPLE_SESSION);

    const element = await AdminOverviewPage();
    expect(mocks.requireServerAdminSession).toHaveBeenCalledTimes(1);
    expect(element).toBeTruthy();
  });
});

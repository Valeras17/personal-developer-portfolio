import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminApiClient } from "./admin-api-client";

const VALID_CSRF_TOKEN_A = "a".repeat(64);
const VALID_CSRF_TOKEN_B = "b".repeat(64);

const SAMPLE_ME = {
  authenticated: true as const,
  owner: {
    id: "11111111-1111-4111-8111-111111111111",
    username: "owner_dev",
    email: "owner@example.dev",
  },
  session: {
    expiresAt: "2026-12-31T23:59:59.000Z",
  },
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("AdminApiClient", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends same-origin requests with credentials: include, cache: no-store, and never touches browser storage", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(SAMPLE_ME, 200));
    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    const result = await client.getSession();

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual(SAMPLE_ME);
    }

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/auth/me");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("include");
    expect(init.cache).toBe("no-store");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBeUndefined();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("acquires and caches CSRF token for authenticated mutations, skips it on GET and pre-session auth, and supports FormData", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/auth/login") {
        return jsonResponse({ authenticated: false, requiresTwoFactor: true }, 200);
      }
      if (url === "/api/auth/csrf") {
        return jsonResponse({ csrfToken: VALID_CSRF_TOKEN_A }, 200);
      }
      if (url === "/api/admin/profile" && init?.method === "PUT") {
        return jsonResponse({ updated: true }, 200);
      }
      if (url === "/api/admin/media/upload" && init?.method === "POST") {
        return jsonResponse({ id: "media-1" }, 201);
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    // Pre-session login must NOT request or attach CSRF
    const loginRes = await client.login({ identifier: "owner_dev", password: "Secret!Password1" });
    expect(loginRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const loginHeaders = (fetchMock.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>;
    expect(loginHeaders["X-CSRF-Token"]).toBeUndefined();

    // First authenticated mutation fetches CSRF once and attaches X-CSRF-Token
    const putRes = await client.put<{ updated: boolean }>("/api/admin/profile", {
      fullName: "Ada",
    });
    expect(putRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3); // login + csrf + put
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/auth/csrf");
    const putInit = fetchMock.mock.calls[2]?.[1] as RequestInit;
    expect(putInit.credentials).toBe("include");
    expect((putInit.headers as Record<string, string>)["X-CSRF-Token"]).toBe(VALID_CSRF_TOKEN_A);
    expect((putInit.headers as Record<string, string>)["Content-Type"]).toBe("application/json");

    // Second mutation reuses cached CSRF token and preserves FormData without forcing Content-Type
    const formData = new FormData();
    formData.append("kind", "image");
    const uploadRes = await client.post<{ id: string }>("/api/admin/media/upload", formData);
    expect(uploadRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(4); // no second /api/auth/csrf call
    const uploadInit = fetchMock.mock.calls[3]?.[1] as RequestInit;
    expect((uploadInit.headers as Record<string, string>)["X-CSRF-Token"]).toBe(VALID_CSRF_TOKEN_A);
    expect((uploadInit.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    expect(uploadInit.body).toBe(formData);
  });

  it("refreshes CSRF token and retries once on 403 CSRF_INVALID, but does not retry on ORIGIN_NOT_ALLOWED", async () => {
    let csrfCalls = 0;
    let mutationCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      void _init;
      const url = String(input);
      if (url === "/api/auth/csrf") {
        csrfCalls += 1;
        return jsonResponse({
          csrfToken: csrfCalls === 1 ? VALID_CSRF_TOKEN_A : VALID_CSRF_TOKEN_B,
        });
      }
      if (url === "/api/admin/skills") {
        mutationCalls += 1;
        if (mutationCalls === 1) {
          return jsonResponse(
            { error: { code: "CSRF_INVALID", message: "Invalid or missing CSRF token." } },
            403,
          );
        }
        return jsonResponse({ id: "skill-1" }, 201);
      }
      if (url === "/api/admin/origin-fail") {
        return jsonResponse(
          { error: { code: "ORIGIN_NOT_ALLOWED", message: "Request origin is not allowed." } },
          403,
        );
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    const res = await client.post<{ id: string }>("/api/admin/skills", { name: "TypeScript" });
    expect(res.ok).toBe(true);
    expect(csrfCalls).toBe(2);
    expect(mutationCalls).toBe(2);

    // Verify retry sent refreshed token B
    const retryHeaders = fetchMock.mock.calls[3]?.[1]?.headers as Record<string, string>;
    expect(retryHeaders["X-CSRF-Token"]).toBe(VALID_CSRF_TOKEN_B);

    // ORIGIN_NOT_ALLOWED must NOT trigger CSRF refresh retry
    const originRes = await client.post("/api/admin/origin-fail", {});
    expect(originRes.ok).toBe(false);
    if (!originRes.ok) {
      expect(originRes.error.status).toBe(403);
      expect(originRes.error.code).toBe("ORIGIN_NOT_ALLOWED");
    }
    expect(csrfCalls).toBe(2);
  });

  it("handles malformed JSON, non-JSON proxy errors, 204 empty responses, and network errors safely", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("<html><body>Bad Gateway internal-host:4000</body></html>", {
          status: 502,
          headers: { "Content-Type": "text/html" },
        }),
      )
      .mockResolvedValueOnce(
        new Response("{invalid json", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockRejectedValueOnce(new TypeError("ECONNREFUSED 127.0.0.1:4000 secret"));

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    // 502 HTML response -> safe generic error, no raw HTML leaked
    const badGateway = await client.get("/api/admin/profile");
    expect(badGateway.ok).toBe(false);
    if (!badGateway.ok) {
      expect(badGateway.error.status).toBe(502);
      expect(badGateway.error.message).not.toContain("internal-host");
      expect(badGateway.error.message).not.toContain("<html>");
    }

    // 200 malformed JSON -> INVALID_RESPONSE
    const malformed = await client.get("/api/admin/profile");
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error.code).toBe("INVALID_RESPONSE");
    }

    // 204 No Content -> ok
    const noContent = await client.get("/api/admin/empty");
    expect(noContent).toEqual({ ok: true, status: 204, data: undefined });

    // Network rejection -> safe NETWORK_ERROR without leaking low-level message
    const networkErr = await client.get("/api/admin/profile");
    expect(networkErr.ok).toBe(false);
    if (!networkErr.ok) {
      expect(networkErr.error.status).toBe(0);
      expect(networkErr.error.code).toBe("NETWORK_ERROR");
      expect(networkErr.error.message).not.toContain("ECONNREFUSED");
      expect(networkErr.error.message).not.toContain("secret");
    }
  });

  it("clears CSRF token and notifies unauthorized listeners on 401 for protected routes, but not on login/2FA 401", async () => {
    const onUnauthorized = vi.fn();
    let csrfCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      void _init;
      const url = String(input);
      if (url === "/api/auth/login") {
        return jsonResponse(
          { error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials." } },
          401,
        );
      }
      if (url === "/api/auth/verify-2fa") {
        return jsonResponse(
          { error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials." } },
          401,
        );
      }
      if (url === "/api/auth/csrf") {
        csrfCalls += 1;
        return jsonResponse({ csrfToken: VALID_CSRF_TOKEN_A }, 200);
      }
      if (url === "/api/admin/projects") {
        return jsonResponse(
          { error: { code: "UNAUTHORIZED", message: "Authentication required." } },
          401,
        );
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
      onUnauthorized,
    });

    // Login & verify-2fa 401 must NOT trigger workspace session expiration listener
    await client.login({ identifier: "owner", password: "wrong" });
    await client.verifyTwoFactor({ totpCode: "000000" });
    expect(onUnauthorized).not.toHaveBeenCalled();

    // Prime CSRF token, then hit 401 on protected endpoint
    await client.getCsrfToken();
    expect(csrfCalls).toBe(1);

    const expiredRes = await client.get("/api/admin/projects");
    expect(expiredRes.ok).toBe(false);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledWith({
      path: "/api/admin/projects",
      code: "UNAUTHORIZED",
    });

    // Cached CSRF token must have been cleared by 401
    await client.getCsrfToken();
    expect(csrfCalls).toBe(2);
  });

  it("sends CSRF token on logout and clears cached CSRF only when logout succeeds", async () => {
    let csrfCalls = 0;
    let logoutFail = true;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/auth/csrf") {
        csrfCalls += 1;
        return jsonResponse({ csrfToken: VALID_CSRF_TOKEN_A }, 200);
      }
      if (url === "/api/auth/logout" && init?.method === "POST") {
        if (logoutFail) {
          return jsonResponse(
            { error: { code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" } },
            500,
          );
        }
        return jsonResponse({ ok: true }, 200);
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    const failedLogout = await client.logout();
    expect(failedLogout.ok).toBe(false);
    expect(csrfCalls).toBe(1);

    // Retry logout succeeds using CSRF token and then clears cached token
    logoutFail = false;
    const okLogout = await client.logout();
    expect(okLogout).toEqual({ ok: true, status: 200, data: { ok: true } });

    const logoutHeaders = fetchMock.mock.calls[2]?.[1]?.headers as Record<string, string>;
    expect(logoutHeaders["X-CSRF-Token"]).toBe(VALID_CSRF_TOKEN_A);

    // Next CSRF fetch hits server again because logout cleared the cached token
    await client.getCsrfToken();
    expect(csrfCalls).toBe(2);
  });
});

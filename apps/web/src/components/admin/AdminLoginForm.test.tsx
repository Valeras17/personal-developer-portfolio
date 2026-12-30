import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminApiClient } from "@/lib/admin-api-client";

const routerMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMocks,
}));

import { AdminLoginForm } from "./AdminLoginForm";

const SAMPLE_OWNER = {
  id: "11111111-1111-4111-8111-111111111111",
  username: "valera_owner",
  email: "owner@portfolio.dev",
};

const SAMPLE_ME = {
  authenticated: true as const,
  owner: SAMPLE_OWNER,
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

describe("AdminLoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("completes two-step password -> TOTP flow, confirms /api/auth/me before navigating, and prevents duplicate submissions", async () => {
    let resolveLogin!: (res: Response) => void;
    const calls: Array<{ url: string; method?: string; body?: string; csrf?: string }> = [];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({
        url,
        method: init?.method,
        body: typeof init?.body === "string" ? init.body : undefined,
        csrf: headers["X-CSRF-Token"],
      });

      if (url === "/api/auth/login") {
        return new Promise<Response>((resolve) => {
          resolveLogin = resolve;
        });
      }
      if (url === "/api/auth/verify-2fa") {
        return Promise.resolve(jsonResponse(SAMPLE_ME, 200));
      }
      if (url === "/api/auth/me") {
        return Promise.resolve(jsonResponse(SAMPLE_ME, 200));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(<AdminLoginForm client={client} />);

    fireEvent.change(screen.getByLabelText(/Username or email/i), {
      target: { value: "valera_owner" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "Owner!Password#2026" },
    });

    const submitBtn = screen.getByRole("button", { name: "Continue" });
    fireEvent.click(submitBtn);
    // Duplicate click while in flight must be ignored
    fireEvent.click(submitBtn);

    expect(calls).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();

    resolveLogin(jsonResponse({ authenticated: false, requiresTwoFactor: true }, 200));

    // Must transition to step 2 and NOT navigate after password alone
    await waitFor(() => {
      expect(screen.getByText(/Step 2 of 2/i)).toBeInTheDocument();
    });
    expect(routerMocks.replace).not.toHaveBeenCalled();
    expect(calls[0]?.csrf).toBeUndefined();

    // Submit TOTP code
    fireEvent.change(screen.getByLabelText(/Authenticator code/i), {
      target: { value: " 123456 " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    await waitFor(() => {
      expect(routerMocks.replace).toHaveBeenCalledWith("/admin");
    });

    expect(calls.map((c) => c.url)).toEqual([
      "/api/auth/login",
      "/api/auth/verify-2fa",
      "/api/auth/me",
    ]);
    expect(JSON.parse(calls[1]!.body!)).toEqual({ totpCode: "123456" });
    expect(calls[1]?.csrf).toBeUndefined();
    expect(routerMocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("supports switching to recovery code verification and sends the exact recoveryCode payload", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/auth/login") {
        return jsonResponse({ authenticated: false, requiresTwoFactor: true }, 200);
      }
      if (url === "/api/auth/verify-2fa") {
        expect(JSON.parse(String(init?.body))).toEqual({ recoveryCode: "ABCD-EFGH-JKLM" });
        return jsonResponse({ ...SAMPLE_ME, remainingRecoveryCodes: 9 }, 200);
      }
      if (url === "/api/auth/me") {
        return jsonResponse(SAMPLE_ME, 200);
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(<AdminLoginForm client={client} />);

    fireEvent.change(screen.getByLabelText(/Username or email/i), {
      target: { value: "owner@portfolio.dev" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "Owner!Password#2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Recovery code" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Recovery code" }));
    expect(screen.getByRole("button", { name: "Recovery code" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.change(screen.getByLabelText(/Recovery code/i), {
      target: { value: "ABCD-EFGH-JKLM" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    await waitFor(() => {
      expect(routerMocks.replace).toHaveBeenCalledWith("/admin");
    });
  });

  it("handles invalid credentials, rate limits, invalid 2FA codes, and expired pre-auth with return to password stage", async () => {
    let currentTime = 1_000_000;
    let loginAttempt = 0;
    let twoFactorAttempt = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/login") {
        loginAttempt += 1;
        if (loginAttempt === 1) {
          return jsonResponse(
            { error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials." } },
            401,
          );
        }
        if (loginAttempt === 2) {
          return jsonResponse(
            {
              error: {
                code: "RATE_LIMITED",
                message: "Too many requests.",
                details: { retryAfterSeconds: 180 },
              },
            },
            429,
            { "Retry-After": "180" },
          );
        }
        return jsonResponse({ authenticated: false, requiresTwoFactor: true }, 200);
      }

      if (url === "/api/auth/verify-2fa") {
        twoFactorAttempt += 1;
        if (twoFactorAttempt === 1) {
          return jsonResponse(
            { error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials." } },
            401,
          );
        }
        if (twoFactorAttempt === 2) {
          return jsonResponse(
            {
              error: {
                code: "RATE_LIMITED",
                message: "Too many requests.",
                details: { retryAfterSeconds: 45 },
              },
            },
            429,
          );
        }
        return jsonResponse(
          { error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials." } },
          401,
        );
      }

      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(<AdminLoginForm client={client} nowMs={() => currentTime} />);

    fireEvent.change(screen.getByLabelText(/Username or email/i), {
      target: { value: "valera_owner" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "WrongPassword123!" },
    });

    // 1. Invalid credentials
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Invalid username, email, or password/i);
    });

    // 2. Rate limited on login
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Too many sign-in attempts.*3 minutes/i);
    });

    // 3. Valid credentials -> step 2
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => {
      expect(screen.getByText(/Step 2 of 2/i)).toBeInTheDocument();
    });

    // 4. Invalid 2FA code (within 5-min window)
    fireEvent.change(screen.getByLabelText(/Authenticator code/i), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /The verification code is invalid, or your 5-minute verification step has expired/i,
      );
    });

    // 5. Rate limited on 2FA
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Too many verification attempts.*45 seconds/i,
      );
    });

    // 6. Expired pre-authentication window (> 5 minutes) -> explicit expired message + return to password stage
    currentTime += 6 * 60 * 1000;
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Your verification step has expired/i);
    });

    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.getByText(/Step 1 of 2/i)).toBeInTheDocument();
    // Identifier preserved, password cleared
    expect(screen.getByLabelText(/Username or email/i)).toHaveValue("valera_owner");
    expect(screen.getByLabelText(/Password/i)).toHaveValue("");
    expect(routerMocks.replace).not.toHaveBeenCalled();
  });

  it("does not navigate to /admin if /api/auth/me fails after 2FA verification", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/login") {
        return jsonResponse({ authenticated: false, requiresTwoFactor: true }, 200);
      }
      if (url === "/api/auth/verify-2fa") {
        return jsonResponse(SAMPLE_ME, 200);
      }
      if (url === "/api/auth/me") {
        return jsonResponse(
          { error: { code: "UNAUTHORIZED", message: "Authentication required." } },
          401,
        );
      }
      return jsonResponse({}, 404);
    });

    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    render(<AdminLoginForm client={client} />);

    fireEvent.change(screen.getByLabelText(/Username or email/i), { target: { value: "owner" } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: "Secret!123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Authenticator code/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Authenticator code/i), { target: { value: "654321" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/session could not be verified/i);
    });
    expect(routerMocks.replace).not.toHaveBeenCalled();
  });

  it("redirects an already-authenticated user away from login when checkExistingSession is enabled", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(SAMPLE_ME, 200));
    const client = createAdminApiClient({ fetchImpl: fetchMock as unknown as typeof fetch });

    render(<AdminLoginForm client={client} checkExistingSession />);

    expect(screen.getByRole("status")).toHaveTextContent(/Checking existing session/i);
    expect(screen.queryByLabelText(/Password/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(routerMocks.replace).toHaveBeenCalledWith("/admin");
    });
  });
});

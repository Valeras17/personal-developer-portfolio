import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authMeResponseSchema, type AuthMeResponse } from "@portfolio/shared";
import { getInternalApiUrl } from "./site-config";

export type ServerAdminSessionResult =
  | { status: "authenticated"; session: AuthMeResponse }
  | { status: "unauthenticated" }
  | { status: "unavailable" };

export interface ServerAdminSessionOptions {
  cookieHeader?: string;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Validates the current administrative session directly against Express `GET /api/auth/me`
 * by forwarding incoming request cookies over loopback. Never trusts cookie presence alone
 * and always fails closed when the backend rejects or is unreachable.
 */
export async function getServerAdminSession(
  options: ServerAdminSessionOptions = {},
): Promise<ServerAdminSessionResult> {
  const cookieHeader =
    options.cookieHeader !== undefined ? options.cookieHeader : (await cookies()).toString();

  if (cookieHeader.trim().length === 0) {
    return { status: "unauthenticated" };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = (options.baseUrl ?? getInternalApiUrl()).replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const response = await fetchImpl(`${baseUrl}/api/auth/me`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Cookie: cookieHeader,
      },
      cache: "no-store",
      signal:
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(timeoutMs)
          : undefined,
    });

    if (response.status === 401) {
      return { status: "unauthenticated" };
    }

    if (!response.ok) {
      return { status: "unavailable" };
    }

    const payload: unknown = await response.json();
    const parsed = authMeResponseSchema.safeParse(payload);
    if (!parsed.success) {
      return { status: "unavailable" };
    }

    return {
      status: "authenticated",
      session: parsed.data,
    };
  } catch {
    return { status: "unavailable" };
  }
}

export const getCachedServerAdminSession = cache(() => getServerAdminSession());

/**
 * Enforces an authenticated Owner session inside `/admin` Server Components and layouts.
 * Redirects unauthenticated or unverifiable visitors to `/admin/login` before any
 * protected workspace markup is rendered.
 */
export async function requireServerAdminSession(): Promise<AuthMeResponse> {
  const result = await getCachedServerAdminSession();
  if (result.status !== "authenticated") {
    redirect("/admin/login");
  }
  return result.session;
}

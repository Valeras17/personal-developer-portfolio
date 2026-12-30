"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AuthMeResponse } from "@portfolio/shared";
import { adminApiClient, type AdminApiClient } from "@/lib/admin-api-client";

export type AdminAuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AdminAuthContextValue {
  status: AdminAuthStatus;
  session: AuthMeResponse | null;
  client: AdminApiClient;
  isLoggingOut: boolean;
  logoutError: string | null;
  clearLogoutError: () => void;
  refreshSession: () => Promise<boolean>;
  logout: () => Promise<boolean>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export interface AdminAuthProviderProps {
  /**
   * When provided by a Server Component layout after validating `/api/auth/me`,
   * the provider starts immediately in the authenticated state without flashing
   * a loading screen. When omitted, the provider starts in `loading` and verifies
   * `/api/auth/me` on mount before revealing protected workspace children.
   */
  initialSession?: AuthMeResponse | null;
  client?: AdminApiClient;
  children: ReactNode;
}

export function AdminAuthProvider({
  initialSession,
  client = adminApiClient,
  children,
}: AdminAuthProviderProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [status, setStatus] = useState<AdminAuthStatus>(() =>
    initialSession ? "authenticated" : "loading",
  );
  const [session, setSession] = useState<AuthMeResponse | null>(() => initialSession ?? null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const redirectedRef = useRef(false);
  const loggingOutRef = useRef(false);
  const lastInitialSessionRef = useRef<AuthMeResponse | null | undefined>(initialSession);

  const redirectToLogin = useCallback(
    (reason?: "session_expired") => {
      if (redirectedRef.current || pathname === "/admin/login") {
        return;
      }
      redirectedRef.current = true;
      const target = reason ? `/admin/login?reason=${reason}` : "/admin/login";
      router.replace(target);
      router.refresh();
    },
    [pathname, router],
  );

  const redirectToLoginRef = useRef(redirectToLogin);
  useEffect(() => {
    redirectToLoginRef.current = redirectToLogin;
  }, [redirectToLogin]);

  // Subscribe to global 401 unauthorized responses from any authenticated API call
  useEffect(() => {
    return client.subscribeUnauthorized(() => {
      setSession(null);
      setStatus("unauthenticated");
      setLogoutError(null);
      redirectToLoginRef.current("session_expired");
    });
  }, [client]);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    const result = await client.getSession({ suppressUnauthorizedEvent: true });
    if (result.ok && result.data.authenticated) {
      redirectedRef.current = false;
      setSession(result.data);
      setStatus("authenticated");
      return true;
    }

    client.clearCsrfToken();
    setSession(null);
    setStatus("unauthenticated");
    redirectToLoginRef.current(
      !result.ok && result.error.status === 401 ? "session_expired" : undefined,
    );
    return false;
  }, [client]);

  // Verify session on mount when no SSR-verified initialSession was supplied.
  // Sync only when initialSession itself changes so navigation/re-renders never re-trigger loading
  // or resurrect a cleared session.
  useEffect(() => {
    if (initialSession) {
      if (lastInitialSessionRef.current !== initialSession) {
        lastInitialSessionRef.current = initialSession;
        redirectedRef.current = false;
        setSession(initialSession);
        setStatus("authenticated");
      }
      return;
    }

    lastInitialSessionRef.current = initialSession;
    let cancelled = false;

    const verify = async () => {
      setStatus("loading");
      const result = await client.getSession({ suppressUnauthorizedEvent: true });
      if (cancelled) {
        return;
      }

      if (result.ok && result.data.authenticated) {
        redirectedRef.current = false;
        setSession(result.data);
        setStatus("authenticated");
        return;
      }

      client.clearCsrfToken();
      setSession(null);
      setStatus("unauthenticated");
      redirectToLoginRef.current(
        !result.ok && result.error.status === 401 ? "session_expired" : undefined,
      );
    };

    void verify();

    return () => {
      cancelled = true;
    };
  }, [client, initialSession]);

  const clearLogoutError = useCallback(() => {
    setLogoutError(null);
  }, []);

  const logout = useCallback(async (): Promise<boolean> => {
    if (loggingOutRef.current) {
      return false;
    }

    loggingOutRef.current = true;
    setIsLoggingOut(true);
    setLogoutError(null);

    try {
      const result = await client.logout();
      if (result.ok) {
        setSession(null);
        setStatus("unauthenticated");
        redirectToLogin();
        return true;
      }

      if (result.error.status === 401) {
        // Session was already expired/revoked on the server; clear local state and redirect.
        setSession(null);
        setStatus("unauthenticated");
        redirectToLogin("session_expired");
        return false;
      }

      if (result.error.status === 429) {
        setLogoutError(
          "Too many sign-out requests were sent recently. Please wait a moment and try again.",
        );
      } else {
        setLogoutError(
          "Unable to complete sign-out on the server. Your session may still be active; please try again.",
        );
      }
      return false;
    } finally {
      loggingOutRef.current = false;
      setIsLoggingOut(false);
    }
  }, [client, redirectToLogin]);

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      status,
      session,
      client,
      isLoggingOut,
      logoutError,
      clearLogoutError,
      refreshSession,
      logout,
    }),
    [status, session, client, isLoggingOut, logoutError, clearLogoutError, refreshSession, logout],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error("useAdminAuth must be used within an AdminAuthProvider.");
  }
  return ctx;
}

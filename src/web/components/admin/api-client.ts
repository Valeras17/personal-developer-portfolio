import type { AdminUser } from "./types.js";

export class ApiClientError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
  }
}

interface AuthSessionPayload {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: AdminUser;
}

/**
 * In-memory authenticated API client for the React 19 Admin CMS.
 * Keeps short-lived access JWTs strictly in JS heap memory (never localStorage/sessionStorage),
 * relies on the server-managed `HttpOnly` refresh cookie for transparent renewal, and fetches
 * protected media previews via Authorization headers into revocable Blob URLs.
 */
export class AdminApiClient {
  private accessToken: string | null = null;
  private inflightRefresh: Promise<AdminUser | null> | null = null;
  private readonly onSessionExpired: () => void;

  constructor(onSessionExpired: () => void) {
    this.onSessionExpired = onSessionExpired;
  }

  public hasToken(): boolean {
    return this.accessToken !== null;
  }

  public clearToken(): void {
    this.accessToken = null;
  }

  public async login(email: string, password: string): Promise<AdminUser> {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<AuthSessionPayload> & {
      error?: string;
    };

    if (!res.ok || !data.accessToken || !data.user) {
      throw new ApiClientError(res.status, data.error ?? "Sign in failed");
    }

    this.accessToken = data.accessToken;
    return data.user;
  }

  public async refresh(): Promise<AdminUser | null> {
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }

    this.inflightRefresh = (async () => {
      try {
        const res = await fetch("/api/auth/refresh", {
          method: "POST",
          credentials: "same-origin",
        });

        if (!res.ok) {
          this.accessToken = null;
          return null;
        }

        const data = (await res.json()) as AuthSessionPayload;
        this.accessToken = data.accessToken;
        return data.user;
      } catch {
        this.accessToken = null;
        return null;
      } finally {
        this.inflightRefresh = null;
      }
    })();

    return this.inflightRefresh;
  }

  public async logout(): Promise<void> {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } finally {
      this.accessToken = null;
    }
  }

  private async fetchWithAutoRefresh(
    url: string,
    init: RequestInit,
    allowRetry = true
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.accessToken) {
      headers.set("Authorization", `Bearer ${this.accessToken}`);
    }

    const res = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers,
    });

    if (res.status === 401 && allowRetry) {
      const refreshedUser = await this.refresh();
      if (refreshedUser && this.accessToken) {
        return this.fetchWithAutoRefresh(url, init, false);
      }
      this.accessToken = null;
      this.onSessionExpired();
    }

    return res;
  }

  public async requestJson<T>(
    url: string,
    options?: { method?: string; body?: unknown }
  ): Promise<T> {
    const method = options?.method ?? "GET";
    const headers: Record<string, string> = {};
    let payload: string | undefined;

    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(options.body);
    }

    const res = await this.fetchWithAutoRefresh(url, {
      method,
      headers,
      ...(payload !== undefined ? { body: payload } : {}),
    });

    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) {
      throw new ApiClientError(res.status, data.error ?? `Request failed (${res.status})`);
    }
    return data;
  }

  public async uploadFormData<T>(
    url: string,
    method: "POST" | "PUT",
    formData: FormData
  ): Promise<T> {
    const res = await this.fetchWithAutoRefresh(url, {
      method,
      body: formData,
    });

    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) {
      throw new ApiClientError(res.status, data.error ?? `Upload failed (${res.status})`);
    }
    return data;
  }

  /**
   * Fetches protected Draft/Admin media into a temporary in-memory Blob URL using the
   * Authorization header so access tokens never appear in URLs, DOM attributes, or logs.
   */
  public async fetchProtectedMediaBlob(url: string): Promise<{
    objectUrl: string;
    contentType: string;
    revoke: () => void;
  }> {
    const res = await this.fetchWithAutoRefresh(url, { method: "GET" });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiClientError(res.status, errBody.error ?? "Failed to load media preview");
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    return {
      objectUrl,
      contentType: res.headers.get("content-type") ?? blob.type,
      revoke: () => URL.revokeObjectURL(objectUrl),
    };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
}

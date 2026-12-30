import {
  authMeResponseSchema,
  authOwnerPublicSchema,
  csrfTokenResponseSchema,
  type AuthMeResponse,
  type LoginRequestInput,
  type VerifyTwoFactorRequestInput,
} from "@portfolio/shared";

export type AdminHttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface AdminApiErrorInfo {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
  fieldErrors?: Record<string, string[]>;
  formErrors?: string[];
}

export type AdminApiResult<T> =
  { ok: true; status: number; data: T } | { ok: false; error: AdminApiErrorInfo };

export interface AdminRequestOptions<T> {
  method?: AdminHttpMethod;
  body?: unknown;
  headers?: Record<string, string>;
  /**
   * Override whether an X-CSRF-Token header is required.
   * Defaults to true for state-changing methods (POST/PUT/PATCH/DELETE) except
   * pre-session auth endpoints (/api/auth/login and /api/auth/verify-2fa).
   */
  requiresCsrf?: boolean;
  /**
   * Suppress notifying global 401 unauthorized listeners for this call
   * (used for pre-session auth endpoints and explicit session probes).
   */
  suppressUnauthorizedEvent?: boolean;
  /**
   * Optional runtime validator for JSON response payloads.
   */
  validate?: (payload: unknown) => payload is T;
  signal?: AbortSignal;
}

export interface UnauthorizedEventContext {
  path: string;
  code: string;
}

export type UnauthorizedListener = (context: UnauthorizedEventContext) => void;

export type LoginResponseData =
  | {
      stage: "requires_two_factor";
      authenticated: false;
      requiresTwoFactor: true;
    }
  | {
      stage: "authenticated";
      authenticated: true;
      owner: AuthMeResponse["owner"];
      session: AuthMeResponse["session"];
      remainingRecoveryCodes?: number;
    };

export interface VerifyTwoFactorResponseData {
  authenticated: true;
  owner: AuthMeResponse["owner"];
  session: AuthMeResponse["session"];
  remainingRecoveryCodes?: number;
}

export interface LogoutResponseData {
  ok: true;
}

export interface AdminApiClientOptions {
  fetchImpl?: typeof fetch;
  onUnauthorized?: UnauthorizedListener;
}

const SAFE_METHODS = new Set<AdminHttpMethod>(["GET", "HEAD"]);
const PRE_SESSION_AUTH_PATHS = new Set(["/api/auth/login", "/api/auth/verify-2fa"]);

function isLoginRequiresTwoFactorPayload(
  payload: unknown,
): payload is { authenticated: false; requiresTwoFactor: true } {
  return isObject(payload) && payload.authenticated === false && payload.requiresTwoFactor === true;
}

function parseAuthenticatedLoginPayload(payload: unknown): VerifyTwoFactorResponseData | null {
  if (!isObject(payload) || payload.authenticated !== true || !isObject(payload.session)) {
    return null;
  }
  const ownerParsed = authOwnerPublicSchema.safeParse(payload.owner);
  if (!ownerParsed.success || typeof payload.session.expiresAt !== "string") {
    return null;
  }
  const rawRemaining = payload.remainingRecoveryCodes;
  if (
    rawRemaining !== undefined &&
    (typeof rawRemaining !== "number" || !Number.isInteger(rawRemaining) || rawRemaining < 0)
  ) {
    return null;
  }
  return {
    authenticated: true,
    owner: ownerParsed.data,
    session: { expiresAt: payload.session.expiresAt },
    ...(rawRemaining !== undefined ? { remainingRecoveryCodes: rawRemaining } : {}),
  };
}

function isLogoutResponsePayload(payload: unknown): payload is LogoutResponseData {
  return isObject(payload) && payload.ok === true;
}

interface RawApiErrorBody {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: {
      fieldErrors?: unknown;
      formErrors?: unknown;
      retryAfterSeconds?: unknown;
    };
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizePath(path: string): string {
  const withoutQuery = path.split("?")[0] ?? path;
  return withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
}

function extractRetryAfterSeconds(
  response: Response,
  rawBody: RawApiErrorBody | null,
): number | undefined {
  const fromBody = rawBody?.error?.details?.retryAfterSeconds;
  if (typeof fromBody === "number" && Number.isFinite(fromBody) && fromBody > 0) {
    return Math.ceil(fromBody);
  }
  const headerVal = response.headers.get("retry-after");
  if (headerVal) {
    const parsed = Number.parseInt(headerVal, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return undefined;
}

function extractFieldErrors(raw: unknown): Record<string, string[]> | undefined {
  if (!isObject(raw)) {
    return undefined;
  }
  const cleaned: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) {
      const messages = value.filter(
        (item): item is string => typeof item === "string" && item.trim().length > 0,
      );
      if (messages.length > 0) {
        cleaned[key] = messages;
      }
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function extractFormErrors(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const messages = raw.filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0,
  );
  return messages.length > 0 ? messages : undefined;
}

function defaultMessageForStatus(status: number): string {
  if (status === 401) {
    return "Authentication required.";
  }
  if (status === 403) {
    return "Request could not be authorized. Refresh and try again.";
  }
  if (status === 429) {
    return "Too many requests. Please wait before trying again.";
  }
  if (status >= 500) {
    return "The service is temporarily unavailable. Please try again shortly.";
  }
  return "The request could not be completed.";
}

async function safeParseJson(
  response: Response,
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return { ok: false };
  }
  if (text.trim().length === 0) {
    return { ok: true, value: null };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function buildErrorInfo(
  response: Response,
  parsed: { ok: true; value: unknown } | { ok: false },
): AdminApiErrorInfo {
  const rawBody = parsed.ok && isObject(parsed.value) ? (parsed.value as RawApiErrorBody) : null;

  const rawCode =
    typeof rawBody?.error?.code === "string" && rawBody.error.code.trim().length > 0
      ? rawBody.error.code.trim()
      : response.status === 401
        ? "UNAUTHORIZED"
        : response.status === 429
          ? "RATE_LIMITED"
          : "HTTP_ERROR";

  const rawMessage =
    typeof rawBody?.error?.message === "string" && rawBody.error.message.trim().length > 0
      ? rawBody.error.message.trim()
      : defaultMessageForStatus(response.status);

  // Never expose raw server details on 5xx responses
  const safeMessage =
    response.status >= 500 ? defaultMessageForStatus(response.status) : rawMessage;

  const retryAfterSeconds = extractRetryAfterSeconds(response, rawBody);
  const fieldErrors = extractFieldErrors(rawBody?.error?.details?.fieldErrors);
  const formErrors = extractFormErrors(rawBody?.error?.details?.formErrors);

  return {
    status: response.status,
    code: rawCode,
    message: safeMessage,
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    ...(fieldErrors !== undefined ? { fieldErrors } : {}),
    ...(formErrors !== undefined ? { formErrors } : {}),
  };
}

export class AdminApiClient {
  private readonly fetchImpl?: typeof fetch;
  private csrfToken: string | null = null;
  private csrfInFlight: Promise<AdminApiResult<string>> | null = null;
  private readonly unauthorizedListeners = new Set<UnauthorizedListener>();

  constructor(options: AdminApiClientOptions = {}) {
    this.fetchImpl = options.fetchImpl;
    if (options.onUnauthorized) {
      this.unauthorizedListeners.add(options.onUnauthorized);
    }
  }

  private getFetch(): typeof fetch {
    return this.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  public subscribeUnauthorized(listener: UnauthorizedListener): () => void {
    this.unauthorizedListeners.add(listener);
    return () => {
      this.unauthorizedListeners.delete(listener);
    };
  }

  public clearCsrfToken(): void {
    this.csrfToken = null;
    this.csrfInFlight = null;
  }

  private notifyUnauthorized(context: UnauthorizedEventContext): void {
    this.clearCsrfToken();
    for (const listener of this.unauthorizedListeners) {
      listener(context);
    }
  }

  private shouldAttachCsrf(method: AdminHttpMethod, path: string, override?: boolean): boolean {
    if (override !== undefined) {
      return override;
    }
    if (SAFE_METHODS.has(method)) {
      return false;
    }
    const normalized = normalizePath(path);
    return !PRE_SESSION_AUTH_PATHS.has(normalized);
  }

  public async getCsrfToken(forceRefresh = false): Promise<AdminApiResult<string>> {
    if (!forceRefresh && this.csrfToken) {
      return { ok: true, status: 200, data: this.csrfToken };
    }

    if (forceRefresh) {
      this.csrfToken = null;
    }

    if (this.csrfInFlight) {
      return this.csrfInFlight;
    }

    const fetchPromise = (async (): Promise<AdminApiResult<string>> => {
      const result = await this.executeRequest<unknown>("/api/auth/csrf", {
        method: "GET",
        requiresCsrf: false,
      });

      if (!result.ok) {
        return result;
      }

      const parsed = csrfTokenResponseSchema.safeParse(result.data);
      if (!parsed.success) {
        return {
          ok: false,
          error: {
            status: result.status,
            code: "INVALID_RESPONSE",
            message: "Unable to verify security token from the server.",
          },
        };
      }

      this.csrfToken = parsed.data.csrfToken;
      return { ok: true, status: result.status, data: parsed.data.csrfToken };
    })();

    this.csrfInFlight = fetchPromise;
    try {
      return await fetchPromise;
    } finally {
      if (this.csrfInFlight === fetchPromise) {
        this.csrfInFlight = null;
      }
    }
  }

  private async executeRequest<T>(
    path: string,
    options: AdminRequestOptions<T>,
    csrfTokenHeader?: string,
  ): Promise<AdminApiResult<T>> {
    const method: AdminHttpMethod = options.method ?? "GET";
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...(options.headers ?? {}),
    };

    if (csrfTokenHeader) {
      headers["X-CSRF-Token"] = csrfTokenHeader;
    }

    let requestBody: BodyInit | undefined;
    if (options.body !== undefined) {
      if (typeof FormData !== "undefined" && options.body instanceof FormData) {
        requestBody = options.body;
      } else {
        headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
        requestBody = JSON.stringify(options.body);
      }
    }

    let response: Response;
    try {
      response = await this.getFetch()(path, {
        method,
        headers,
        credentials: "include",
        cache: "no-store",
        ...(requestBody !== undefined ? { body: requestBody } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch {
      return {
        ok: false,
        error: {
          status: 0,
          code: "NETWORK_ERROR",
          message: "Unable to reach the server. Please check your connection and try again.",
        },
      };
    }

    if (response.status === 204) {
      return { ok: true, status: 204, data: undefined as T };
    }

    const parsed = await safeParseJson(response);

    if (!response.ok) {
      const error = buildErrorInfo(response, parsed);
      if (response.status === 401 && !options.suppressUnauthorizedEvent) {
        this.notifyUnauthorized({ path: normalizePath(path), code: error.code });
      }
      return { ok: false, error };
    }

    if (!parsed.ok) {
      return {
        ok: false,
        error: {
          status: response.status,
          code: "INVALID_RESPONSE",
          message: "The server returned an unexpected response.",
        },
      };
    }

    if (options.validate && !options.validate(parsed.value)) {
      return {
        ok: false,
        error: {
          status: response.status,
          code: "INVALID_RESPONSE",
          message: "The server returned an unexpected response format.",
        },
      };
    }

    return { ok: true, status: response.status, data: parsed.value as T };
  }

  public async request<T>(
    path: string,
    options: AdminRequestOptions<T> = {},
  ): Promise<AdminApiResult<T>> {
    const method: AdminHttpMethod = options.method ?? "GET";
    const needsCsrf = this.shouldAttachCsrf(method, path, options.requiresCsrf);

    if (!needsCsrf) {
      return this.executeRequest(path, options);
    }

    const tokenResult = await this.getCsrfToken(false);
    if (!tokenResult.ok) {
      return tokenResult;
    }

    const firstAttempt = await this.executeRequest(path, options, tokenResult.data);
    if (
      !firstAttempt.ok &&
      firstAttempt.error.status === 403 &&
      firstAttempt.error.code === "CSRF_INVALID"
    ) {
      const refreshedToken = await this.getCsrfToken(true);
      if (!refreshedToken.ok) {
        return refreshedToken;
      }
      return this.executeRequest(path, options, refreshedToken.data);
    }

    return firstAttempt;
  }

  public get<T>(
    path: string,
    options: Omit<AdminRequestOptions<T>, "method" | "body"> = {},
  ): Promise<AdminApiResult<T>> {
    return this.request<T>(path, { ...options, method: "GET" });
  }

  public post<T>(
    path: string,
    body?: unknown,
    options: Omit<AdminRequestOptions<T>, "method" | "body"> = {},
  ): Promise<AdminApiResult<T>> {
    return this.request<T>(path, { ...options, method: "POST", body });
  }

  public put<T>(
    path: string,
    body?: unknown,
    options: Omit<AdminRequestOptions<T>, "method" | "body"> = {},
  ): Promise<AdminApiResult<T>> {
    return this.request<T>(path, { ...options, method: "PUT", body });
  }

  public patch<T>(
    path: string,
    body?: unknown,
    options: Omit<AdminRequestOptions<T>, "method" | "body"> = {},
  ): Promise<AdminApiResult<T>> {
    return this.request<T>(path, { ...options, method: "PATCH", body });
  }

  public delete<T>(
    path: string,
    options: Omit<AdminRequestOptions<T>, "method" | "body"> = {},
  ): Promise<AdminApiResult<T>> {
    return this.request<T>(path, { ...options, method: "DELETE" });
  }

  public async getSession(options?: {
    suppressUnauthorizedEvent?: boolean;
  }): Promise<AdminApiResult<AuthMeResponse>> {
    return this.request<AuthMeResponse>("/api/auth/me", {
      method: "GET",
      requiresCsrf: false,
      suppressUnauthorizedEvent: options?.suppressUnauthorizedEvent,
      validate: (payload): payload is AuthMeResponse =>
        authMeResponseSchema.safeParse(payload).success,
    });
  }

  public async login(input: LoginRequestInput): Promise<AdminApiResult<LoginResponseData>> {
    const result = await this.request<unknown>("/api/auth/login", {
      method: "POST",
      body: input,
      requiresCsrf: false,
      suppressUnauthorizedEvent: true,
    });

    if (!result.ok) {
      return result;
    }

    if (isLoginRequiresTwoFactorPayload(result.data)) {
      return {
        ok: true,
        status: result.status,
        data: {
          stage: "requires_two_factor",
          authenticated: false,
          requiresTwoFactor: true,
        },
      };
    }

    const authParsed = parseAuthenticatedLoginPayload(result.data);
    if (authParsed) {
      this.clearCsrfToken();
      return {
        ok: true,
        status: result.status,
        data: {
          stage: "authenticated",
          ...authParsed,
        },
      };
    }

    return {
      ok: false,
      error: {
        status: result.status,
        code: "INVALID_RESPONSE",
        message: "The server returned an unexpected sign-in response.",
      },
    };
  }

  public async verifyTwoFactor(
    input: VerifyTwoFactorRequestInput,
  ): Promise<AdminApiResult<VerifyTwoFactorResponseData>> {
    const result = await this.request<unknown>("/api/auth/verify-2fa", {
      method: "POST",
      body: input,
      requiresCsrf: false,
      suppressUnauthorizedEvent: true,
    });

    if (!result.ok) {
      return result;
    }

    const parsed = parseAuthenticatedLoginPayload(result.data);
    if (!parsed) {
      return {
        ok: false,
        error: {
          status: result.status,
          code: "INVALID_RESPONSE",
          message: "The server returned an unexpected verification response.",
        },
      };
    }

    this.clearCsrfToken();
    return {
      ok: true,
      status: result.status,
      data: parsed,
    };
  }

  public async logout(): Promise<AdminApiResult<LogoutResponseData>> {
    const result = await this.request<LogoutResponseData>("/api/auth/logout", {
      method: "POST",
      requiresCsrf: true,
      validate: isLogoutResponsePayload,
    });

    if (result.ok) {
      this.clearCsrfToken();
    }

    return result;
  }
}

export function createAdminApiClient(options?: AdminApiClientOptions): AdminApiClient {
  return new AdminApiClient(options);
}

export const adminApiClient = createAdminApiClient();

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { loginRequestSchema, verifyTwoFactorRequestSchema } from "@portfolio/shared";
import {
  adminApiClient,
  type AdminApiClient,
  type AdminApiErrorInfo,
} from "@/lib/admin-api-client";

type LoginStage = "credentials" | "two_factor";
type SecondFactorMode = "totp" | "recovery";

const PREAUTH_WINDOW_MS = 5 * 60 * 1000;

interface CredentialErrors {
  identifier?: string;
  password?: string;
}

export interface AdminLoginFormProps {
  client?: AdminApiClient;
  /**
   * Optional informational banner (e.g., when redirected due to an expired session).
   */
  initialNotice?: string | null;
  /**
   * When true, checks `GET /api/auth/me` on mount and redirects authenticated users
   * directly to `/admin`. The SSR `/admin/login` page performs this check server-side
   * before rendering, so it passes `false` to avoid redundant 401 network noise.
   */
  checkExistingSession?: boolean;
  /**
   * Injectable clock for deterministic testing of pre-authentication expiration cues.
   */
  nowMs?: () => number;
}

function formatRateLimitWait(retryAfterSeconds?: number): string {
  if (!retryAfterSeconds || retryAfterSeconds <= 0) {
    return " Please wait a moment before trying again.";
  }
  if (retryAfterSeconds >= 60) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    return ` Please wait about ${minutes} minute${minutes === 1 ? "" : "s"} before trying again.`;
  }
  return ` Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"} before trying again.`;
}

function describeCredentialError(error: AdminApiErrorInfo): string {
  if (error.status === 401) {
    return "Invalid username, email, or password.";
  }
  if (error.status === 429) {
    return `Too many sign-in attempts.${formatRateLimitWait(error.retryAfterSeconds)}`;
  }
  if (error.status === 403) {
    return "Sign-in request was rejected by origin verification. Reload this page and try again.";
  }
  if (error.status === 0) {
    return error.message;
  }
  return "Unable to sign in right now. Please try again shortly.";
}

function describeTwoFactorError(
  error: AdminApiErrorInfo,
  elapsedSincePreAuthMs: number | null,
): { message: string; expiredHint: boolean } {
  if (error.status === 429) {
    return {
      message: `Too many verification attempts.${formatRateLimitWait(error.retryAfterSeconds)}`,
      expiredHint: false,
    };
  }
  if (error.status === 401) {
    const isLikelyExpired =
      error.code === "PREAUTH_EXPIRED" ||
      (elapsedSincePreAuthMs !== null && elapsedSincePreAuthMs >= PREAUTH_WINDOW_MS);

    if (isLikelyExpired) {
      return {
        message:
          "Your verification step has expired. Return to sign in and enter your credentials again.",
        expiredHint: true,
      };
    }

    return {
      message:
        "The verification code is invalid, or your 5-minute verification step has expired. Try again or return to sign in.",
      expiredHint: false,
    };
  }
  if (error.status === 403) {
    return {
      message: "Verification request was rejected by origin checks. Reload and sign in again.",
      expiredHint: false,
    };
  }
  if (error.status === 0) {
    return { message: error.message, expiredHint: false };
  }
  return {
    message: "Unable to verify your code right now. Please try again shortly.",
    expiredHint: false,
  };
}

export function AdminLoginForm({
  client = adminApiClient,
  initialNotice = null,
  checkExistingSession = false,
  nowMs = () => Date.now(),
}: AdminLoginFormProps) {
  const router = useRouter();

  const [checkingSession, setCheckingSession] = useState(checkExistingSession);
  const [stage, setStage] = useState<LoginStage>("credentials");
  const [factorMode, setFactorMode] = useState<SecondFactorMode>("totp");

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");

  const [credentialErrors, setCredentialErrors] = useState<CredentialErrors>({});
  const [factorError, setFactorError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(initialNotice);
  const [preAuthExpiredHint, setPreAuthExpiredHint] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const preAuthIssuedAtRef = useRef<number | null>(null);

  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const totpRef = useRef<HTMLInputElement>(null);
  const recoveryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!checkExistingSession) {
      return;
    }

    let cancelled = false;

    const checkSession = async () => {
      const result = await client.getSession({ suppressUnauthorizedEvent: true });
      if (cancelled) {
        return;
      }
      if (result.ok && result.data.authenticated) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      setCheckingSession(false);
    };

    void checkSession();

    return () => {
      cancelled = true;
    };
  }, [checkExistingSession, client, router]);

  useEffect(() => {
    if (checkingSession) return;
    if (stage === "two_factor") {
      if (factorMode === "totp") {
        totpRef.current?.focus();
      } else {
        recoveryRef.current?.focus();
      }
    }
  }, [stage, factorMode, checkingSession]);

  const confirmAndNavigateToWorkspace = async (): Promise<boolean> => {
    const sessionCheck = await client.getSession({ suppressUnauthorizedEvent: true });
    if (sessionCheck.ok && sessionCheck.data.authenticated) {
      client.clearCsrfToken();
      router.replace("/admin");
      router.refresh();
      return true;
    }

    setErrorBanner(
      "Authentication succeeded, but your session could not be verified. Confirm cookies are enabled and try signing in again.",
    );
    return false;
  };

  const handleCredentialsSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }

    setErrorBanner(null);
    setInfoNotice(null);
    setPreAuthExpiredHint(false);

    const parsed = loginRequestSchema.safeParse({
      identifier,
      password,
    });

    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const nextErrors: CredentialErrors = {};
      if (flattened.identifier?.[0]) {
        nextErrors.identifier = flattened.identifier[0];
      }
      if (flattened.password?.[0]) {
        nextErrors.password = flattened.password[0];
      }
      setCredentialErrors(nextErrors);
      setErrorBanner("Enter your username or email and password to continue.");
      if (nextErrors.identifier) {
        identifierRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setCredentialErrors({});

    try {
      const result = await client.login({
        identifier: parsed.data.identifier,
        password: parsed.data.password,
      });

      if (!result.ok) {
        if (result.error.status === 400 && result.error.fieldErrors) {
          const nextErrors: CredentialErrors = {};
          if (result.error.fieldErrors.identifier?.[0]) {
            nextErrors.identifier = result.error.fieldErrors.identifier[0];
          }
          if (result.error.fieldErrors.password?.[0]) {
            nextErrors.password = result.error.fieldErrors.password[0];
          }
          setCredentialErrors(nextErrors);
          setErrorBanner("Please review the highlighted fields and try again.");
          return;
        }

        setErrorBanner(describeCredentialError(result.error));
        return;
      }

      if (result.data.stage === "requires_two_factor") {
        // Clear plaintext password from state once step 1 succeeds.
        setPassword("");
        setTotpCode("");
        setRecoveryCode("");
        setFactorError(null);
        setFactorMode("totp");
        setPreAuthExpiredHint(false);
        preAuthIssuedAtRef.current = nowMs();
        setStage("two_factor");
        return;
      }

      // Single-step authentication (only if backend explicitly completes without 2FA).
      setPassword("");
      await confirmAndNavigateToWorkspace();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleTwoFactorSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }

    setErrorBanner(null);
    setFactorError(null);
    setPreAuthExpiredHint(false);

    const payload =
      factorMode === "totp" ? { totpCode: totpCode.trim() } : { recoveryCode: recoveryCode.trim() };

    const parsed = verifyTwoFactorRequestSchema.safeParse(payload);
    if (!parsed.success) {
      const message =
        factorMode === "totp"
          ? "Enter the 6-digit code from your authenticator app."
          : "Enter one of your single-use recovery codes.";
      setFactorError(message);
      setErrorBanner(message);
      if (factorMode === "totp") {
        totpRef.current?.focus();
      } else {
        recoveryRef.current?.focus();
      }
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await client.verifyTwoFactor(parsed.data);

      if (!result.ok) {
        const elapsed =
          preAuthIssuedAtRef.current !== null ? nowMs() - preAuthIssuedAtRef.current : null;
        const described = describeTwoFactorError(result.error, elapsed);
        setErrorBanner(described.message);
        setPreAuthExpiredHint(described.expiredHint);
        return;
      }

      setTotpCode("");
      setRecoveryCode("");
      await confirmAndNavigateToWorkspace();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleReturnToCredentials = () => {
    if (isSubmitting) return;
    setStage("credentials");
    setPassword("");
    setTotpCode("");
    setRecoveryCode("");
    setFactorError(null);
    setErrorBanner(null);
    setPreAuthExpiredHint(false);
    preAuthIssuedAtRef.current = null;
  };

  const handleSwitchFactorMode = (nextMode: SecondFactorMode) => {
    if (isSubmitting || factorMode === nextMode) return;
    setFactorMode(nextMode);
    setFactorError(null);
    setErrorBanner(null);
    setPreAuthExpiredHint(false);
  };

  if (checkingSession) {
    return (
      <div className="admin-auth-status" role="status" aria-live="polite">
        <p className="admin-guard-card__title">Checking existing session…</p>
        <p className="admin-guard-card__description">
          Verifying whether you are already signed in.
        </p>
      </div>
    );
  }

  return (
    <div className="admin-login-flow">
      <p className="admin-login-step" aria-live="polite">
        {stage === "credentials"
          ? "Step 1 of 2 — Owner credentials"
          : "Step 2 of 2 — Two-factor verification"}
      </p>

      {infoNotice && !errorBanner && (
        <div className="form-banner form-banner--info" role="status" aria-live="polite">
          <p className="form-banner__text">{infoNotice}</p>
        </div>
      )}

      {errorBanner && (
        <div className="form-banner form-banner--error" role="alert" aria-live="assertive">
          <p className="form-banner__text">Error: {errorBanner}</p>
        </div>
      )}

      {stage === "credentials" ? (
        <form
          className="contact-form"
          onSubmit={handleCredentialsSubmit}
          noValidate
          aria-busy={isSubmitting}
        >
          <div className="form-field">
            <label htmlFor="admin-identifier" className="form-label">
              Username or email <span aria-hidden="true">*</span>
            </label>
            <input
              ref={identifierRef}
              id="admin-identifier"
              name="identifier"
              type="text"
              required
              maxLength={254}
              autoComplete="username"
              className="form-input"
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value);
                if (credentialErrors.identifier) {
                  setCredentialErrors((prev) => ({ ...prev, identifier: undefined }));
                }
              }}
              aria-invalid={credentialErrors.identifier ? "true" : "false"}
              aria-describedby={credentialErrors.identifier ? "admin-identifier-error" : undefined}
              disabled={isSubmitting}
            />
            {credentialErrors.identifier && (
              <p id="admin-identifier-error" className="form-error" role="alert">
                Error: {credentialErrors.identifier}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="admin-password" className="form-label">
              Password <span aria-hidden="true">*</span>
            </label>
            <input
              ref={passwordRef}
              id="admin-password"
              name="password"
              type="password"
              required
              maxLength={128}
              autoComplete="current-password"
              className="form-input"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (credentialErrors.password) {
                  setCredentialErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              aria-invalid={credentialErrors.password ? "true" : "false"}
              aria-describedby={credentialErrors.password ? "admin-password-error" : undefined}
              disabled={isSubmitting}
            />
            {credentialErrors.password && (
              <p id="admin-password-error" className="form-error" role="alert">
                Error: {credentialErrors.password}
              </p>
            )}
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={isSubmitting}>
              {isSubmitting ? "Signing in…" : "Continue"}
            </button>
          </div>
        </form>
      ) : (
        <form
          className="contact-form"
          onSubmit={handleTwoFactorSubmit}
          noValidate
          aria-busy={isSubmitting}
        >
          <p className="form-hint">
            Complete sign-in using your authenticator app or a single-use recovery code. This
            verification step expires after 5 minutes.
          </p>

          <div className="admin-factor-toggle" role="group" aria-label="Verification method">
            <button
              type="button"
              className="admin-factor-toggle__btn"
              aria-pressed={factorMode === "totp"}
              onClick={() => handleSwitchFactorMode("totp")}
              disabled={isSubmitting}
            >
              Authenticator code
            </button>
            <button
              type="button"
              className="admin-factor-toggle__btn"
              aria-pressed={factorMode === "recovery"}
              onClick={() => handleSwitchFactorMode("recovery")}
              disabled={isSubmitting}
            >
              Recovery code
            </button>
          </div>

          {factorMode === "totp" ? (
            <div className="form-field">
              <label htmlFor="admin-totp-code" className="form-label">
                Authenticator code <span aria-hidden="true">*</span>
              </label>
              <input
                ref={totpRef}
                id="admin-totp-code"
                name="totpCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={16}
                placeholder="123456"
                required
                className="form-input admin-code-input"
                value={totpCode}
                onChange={(event) => {
                  setTotpCode(event.target.value);
                  if (factorError) setFactorError(null);
                }}
                aria-invalid={factorError ? "true" : "false"}
                aria-describedby={
                  factorError ? "admin-totp-hint admin-totp-error" : "admin-totp-hint"
                }
                disabled={isSubmitting}
              />
              <p id="admin-totp-hint" className="form-hint">
                Enter the current 6-digit TOTP code from your authenticator app.
              </p>
              {factorError && (
                <p id="admin-totp-error" className="form-error" role="alert">
                  Error: {factorError}
                </p>
              )}
            </div>
          ) : (
            <div className="form-field">
              <label htmlFor="admin-recovery-code" className="form-label">
                Recovery code <span aria-hidden="true">*</span>
              </label>
              <input
                ref={recoveryRef}
                id="admin-recovery-code"
                name="recoveryCode"
                type="text"
                autoComplete="off"
                spellCheck={false}
                maxLength={32}
                placeholder="XXXX-XXXX-XXXX"
                required
                className="form-input admin-code-input"
                value={recoveryCode}
                onChange={(event) => {
                  setRecoveryCode(event.target.value);
                  if (factorError) setFactorError(null);
                }}
                aria-invalid={factorError ? "true" : "false"}
                aria-describedby={
                  factorError ? "admin-recovery-hint admin-recovery-error" : "admin-recovery-hint"
                }
                disabled={isSubmitting}
              />
              <p id="admin-recovery-hint" className="form-hint">
                Each recovery code can be used only once.
              </p>
              {factorError && (
                <p id="admin-recovery-error" className="form-error" role="alert">
                  Error: {factorError}
                </p>
              )}
            </div>
          )}

          <div className="form-actions admin-login-actions">
            <button
              type="submit"
              className={preAuthExpiredHint ? "btn-secondary" : "btn-primary"}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Verifying…" : "Verify and sign in"}
            </button>
            <button
              type="button"
              className={preAuthExpiredHint ? "btn-primary" : "btn-secondary"}
              onClick={handleReturnToCredentials}
              disabled={isSubmitting}
            >
              Back to sign in
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

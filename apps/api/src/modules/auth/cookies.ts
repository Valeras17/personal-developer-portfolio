import type { CookieOptions } from "express";
import type { ApiConfig } from "../../config/env.js";

export const PREAUTH_COOKIE_NAME = "portfolio_preauth";
export const PREAUTH_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function parseCookieHeader(rawHeader: string | undefined): Record<string, string> {
  if (!rawHeader) {
    return {};
  }

  const parsed: Record<string, string> = {};
  for (const part of rawHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      parsed[name] = decodeURIComponent(rawValue);
    } catch {
      parsed[name] = rawValue;
    }
  }
  return parsed;
}

export function buildSessionCookieBaseOptions(
  config: Pick<ApiConfig, "cookieSecure" | "COOKIE_SAMESITE">,
): CookieOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.COOKIE_SAMESITE,
    path: "/",
  };
}

export function buildSessionCookieOptions(
  config: Pick<ApiConfig, "cookieSecure" | "COOKIE_SAMESITE" | "SESSION_TTL_HOURS">,
): CookieOptions {
  return {
    ...buildSessionCookieBaseOptions(config),
    maxAge: config.SESSION_TTL_HOURS * 60 * 60 * 1000,
  };
}

export function buildPreAuthCookieBaseOptions(
  config: Pick<ApiConfig, "cookieSecure" | "COOKIE_SAMESITE">,
): CookieOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.COOKIE_SAMESITE,
    path: "/api/auth",
  };
}

export function buildPreAuthCookieOptions(
  config: Pick<ApiConfig, "cookieSecure" | "COOKIE_SAMESITE">,
): CookieOptions {
  return {
    ...buildPreAuthCookieBaseOptions(config),
    maxAge: PREAUTH_TTL_MS,
  };
}

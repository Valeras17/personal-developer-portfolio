export { assertTrustedOrigin, evaluateCsrfOrigin, type CsrfCheckResult } from "./csrf.js";
export { createRequireAuth, extractBearerToken, requireRoles } from "./guards.js";
export {
  CMS_PERMISSIONS,
  getPermissionsForRoles,
  hasPermission,
  requirePermission,
  ROLE_PERMISSIONS,
  type CmsPermission,
} from "./permissions.js";
export { signAccessToken, verifyAccessToken, type JwtConfig, type VerifiedAccessToken } from "./jwt.js";
export {
  assertArgon2idSupported,
  DEFAULT_ARGON2ID_PARAMS,
  hashPassword,
  MAX_PASSWORD_BYTES,
  MIN_OWNER_PASSWORD_LENGTH,
  parseArgon2idHash,
  runDummyPasswordVerification,
  verifyPassword,
  type Argon2idParams,
} from "./password.js";
export {
  LoginRateLimiter,
  type AcquireAttemptResult,
  type AcquiredLoginAttempt,
  type LoginRateLimiterOptions,
  type RateLimitDecision,
} from "./rate-limiter.js";
export { authRoutes, type AuthRoutesOptions } from "./routes.js";
export {
  bootstrapOwnerAccount,
  getActiveAuthenticatedUser,
  loginWithPassword,
  revokeRefreshSessionByToken,
  rotateRefreshSession,
  type AuthSessionResult,
  type BootstrapOwnerInput,
  type LoginInput,
  type RefreshInput,
} from "./service.js";
export {
  buildClearRefreshCookieOptions,
  buildRefreshCookieOptions,
  generateOpaqueRefreshToken,
  hashRefreshToken,
  isPlausibleRefreshToken,
} from "./tokens.js";
export {
  ACCESS_TOKEN_TTL_SECONDS,
  AuthError,
  CANONICAL_ROLES,
  normalizeEmail,
  OwnerAlreadyExistsError,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  REFRESH_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_SECONDS,
  type PublicAuthenticatedUser,
  type RefreshRevocationReason,
  type RequestClientContext,
} from "./types.js";

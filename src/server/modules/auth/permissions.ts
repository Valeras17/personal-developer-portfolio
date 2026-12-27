import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import type { RoleName } from "../../db/schema.js";
import { AuthError } from "./types.js";

/**
 * Canonical server-enforced v1 permissions derived from the confirmed role model:
 * - OWNER & ADMIN: Full administrative access (including Site Profile and Primary CV).
 * - EDITOR: Create/edit collection content & manage project/education media, but cannot
 *   publish/unpublish, delete content/media, modify Site Profile, or modify/replace Primary CV.
 * - VIEWER: Read-only administrative access.
 */
export const CMS_PERMISSIONS = [
  "cms:read",
  "cms:write",
  "cms:publish",
  "cms:delete",
  "profile:write",
  "cv:write",
  "media:read",
  "media:write",
  "media:delete",
  "inbox:read",
  "inbox:write",
  "inbox:delete",
] as const;

export type CmsPermission = (typeof CMS_PERMISSIONS)[number];

const FULL_ADMIN_PERMISSIONS: readonly CmsPermission[] = [...CMS_PERMISSIONS];

const EDITOR_PERMISSIONS: readonly CmsPermission[] = [
  "cms:read",
  "cms:write",
  "media:read",
  "media:write",
  "inbox:read",
  "inbox:write",
];

const VIEWER_PERMISSIONS: readonly CmsPermission[] = [
  "cms:read",
  "media:read",
  "inbox:read",
];

export const ROLE_PERMISSIONS: Readonly<Record<RoleName, readonly CmsPermission[]>> = {
  OWNER: FULL_ADMIN_PERMISSIONS,
  ADMIN: FULL_ADMIN_PERMISSIONS,
  EDITOR: EDITOR_PERMISSIONS,
  VIEWER: VIEWER_PERMISSIONS,
};

/**
 * Computes the deduplicated canonical permission list for a set of verified server-side roles.
 */
export function getPermissionsForRoles(roles: readonly RoleName[]): CmsPermission[] {
  const granted = new Set<CmsPermission>();
  for (const role of roles) {
    const list = ROLE_PERMISSIONS[role];
    if (list) {
      for (const perm of list) {
        granted.add(perm);
      }
    }
  }
  return CMS_PERMISSIONS.filter((perm) => granted.has(perm));
}

/**
 * Evaluates whether the provided verified server-side roles grant a specific permission.
 */
export function hasPermission(
  roles: readonly RoleName[],
  permission: CmsPermission
): boolean {
  for (const role of roles) {
    const list = ROLE_PERMISSIONS[role];
    if (list && list.includes(permission)) {
      return true;
    }
  }
  return false;
}

/**
 * Authoritative Fastify `preHandler` enforcing a specific permission against
 * `request.authUser.roles` (populated from DB by `createRequireAuth`).
 */
export function requirePermission(permission: CmsPermission): preHandlerHookHandler {
  return async function enforcePermission(request: FastifyRequest): Promise<void> {
    if (!request.authUser) {
      throw new AuthError(401, "UNAUTHENTICATED", "Authentication required");
    }

    if (!hasPermission(request.authUser.roles, permission)) {
      throw new AuthError(403, "FORBIDDEN", "Insufficient permissions");
    }
  };
}

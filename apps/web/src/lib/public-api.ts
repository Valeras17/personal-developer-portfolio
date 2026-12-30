import { cache } from "react";
import {
  projectSlugSchema,
  type PublicAboutDto,
  type PublicProfileDto,
  type PublicProjectDetailDto,
  type PublicProjectSummaryDto,
  type SkillDto,
} from "@portfolio/shared";
import { getInternalApiUrl } from "./site-config";

export interface PublicProfileResponse {
  initialized: boolean;
  profile: PublicProfileDto | null;
}

export interface PublicAboutResponse {
  initialized: boolean;
  about: PublicAboutDto | null;
}

export interface SkillCategoryGroup {
  category: string;
  skills: SkillDto[];
}

export interface PublicSkillsResponse {
  skills: SkillDto[];
  categories: SkillCategoryGroup[];
}

export interface PublicProjectsResponse {
  projects: PublicProjectSummaryDto[];
}

export interface PublicProjectDetailResponse {
  project: PublicProjectDetailDto;
}

export type ApiFetchResult<T> =
  { ok: true; data: T } | { ok: false; reason: "not_found" | "unavailable" | "invalid_response" };

export interface ApiFetchOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;

async function fetchJson<T>(
  path: string,
  validate: (payload: unknown) => payload is T,
  options: ApiFetchOptions = {},
): Promise<ApiFetchResult<T>> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = (options.baseUrl ?? getInternalApiUrl()).replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal:
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(timeoutMs)
          : undefined,
    });

    if (response.status === 404) {
      return { ok: false, reason: "not_found" };
    }

    if (!response.ok) {
      return { ok: false, reason: "unavailable" };
    }

    const payload: unknown = await response.json();
    if (!validate(payload)) {
      return { ok: false, reason: "invalid_response" };
    }

    return { ok: true, data: payload };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPublicProfileResponse(payload: unknown): payload is PublicProfileResponse {
  return (
    isObject(payload) &&
    typeof payload.initialized === "boolean" &&
    (payload.profile === null || isObject(payload.profile))
  );
}

function isPublicAboutResponse(payload: unknown): payload is PublicAboutResponse {
  return (
    isObject(payload) &&
    typeof payload.initialized === "boolean" &&
    (payload.about === null || isObject(payload.about))
  );
}

function isPublicSkillsResponse(payload: unknown): payload is PublicSkillsResponse {
  return isObject(payload) && Array.isArray(payload.skills) && Array.isArray(payload.categories);
}

function isPublicProjectsResponse(payload: unknown): payload is PublicProjectsResponse {
  return isObject(payload) && Array.isArray(payload.projects);
}

function isPublicProjectDetailResponse(payload: unknown): payload is PublicProjectDetailResponse {
  return (
    isObject(payload) &&
    isObject(payload.project) &&
    typeof payload.project.slug === "string" &&
    typeof payload.project.title === "string"
  );
}

export async function getPublicProfile(
  options?: ApiFetchOptions,
): Promise<ApiFetchResult<PublicProfileResponse>> {
  return fetchJson("/api/profile", isPublicProfileResponse, options);
}

export async function getPublicAbout(
  options?: ApiFetchOptions,
): Promise<ApiFetchResult<PublicAboutResponse>> {
  return fetchJson("/api/about", isPublicAboutResponse, options);
}

export async function getPublicSkills(
  options?: ApiFetchOptions,
): Promise<ApiFetchResult<PublicSkillsResponse>> {
  return fetchJson("/api/skills", isPublicSkillsResponse, options);
}

export async function getFeaturedProjects(
  options?: ApiFetchOptions,
): Promise<ApiFetchResult<PublicProjectsResponse>> {
  return fetchJson("/api/projects?featured=true", isPublicProjectsResponse, options);
}

export async function getPublicProjects(
  options?: ApiFetchOptions,
): Promise<ApiFetchResult<PublicProjectsResponse>> {
  return fetchJson("/api/projects", isPublicProjectsResponse, options);
}

export async function getPublicProjectBySlug(
  slug: string,
  options?: ApiFetchOptions,
): Promise<ApiFetchResult<PublicProjectDetailResponse>> {
  const parsed = projectSlugSchema.safeParse(slug);
  if (!parsed.success) {
    return { ok: false, reason: "not_found" };
  }
  return fetchJson(
    `/api/projects/${encodeURIComponent(parsed.data)}`,
    isPublicProjectDetailResponse,
    options,
  );
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
}

/**
 * Per-request memoized wrappers for React Server Components & generateMetadata().
 * Deduplicates calls within a single SSR render while keeping `cache: "no-store"`
 * fresh across separate HTTP requests.
 */
export const getCachedPublicProfile = cache(() => getPublicProfile());
export const getCachedPublicAbout = cache(() => getPublicAbout());
export const getCachedPublicSkills = cache(() => getPublicSkills());
export const getCachedFeaturedProjects = cache(() => getFeaturedProjects());
export const getCachedPublicProjects = cache(() => getPublicProjects());
export const getCachedPublicProjectBySlug = cache((slug: string) => getPublicProjectBySlug(slug));

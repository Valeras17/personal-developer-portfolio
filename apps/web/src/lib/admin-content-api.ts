import {
  cloudDemoStatusResponseSchema,
  type AdminMediaAssetDto,
  type AdminProfileDto,
  type AdminProjectDto,
  type AssociateProjectMediaInput,
  type CloudDemoEntryDto,
  type CloudDemoStatusResponse,
  type ContactMessageDto,
  type CreateCloudDemoEntryInput,
  type CreateProjectInput,
  type CreateSkillInput,
  type MediaKind,
  type PaginatedCloudDemoEntriesDto,
  type PaginatedContactMessagesDto,
  type PatchProfileInput,
  type ProjectStatus,
  type ReorderSkillsInput,
  type SkillDto,
  type SocialLinksInput,
  type UpdateCloudDemoEntryInput,
  type UpdateMediaMetadataInput,
  type UpdateProjectInput,
  type UpdateSeoInput,
  type UpdateSkillInput,
  type UploadMediaFieldsInput,
  type UpsertProfileInput,
} from "@portfolio/shared";
import type { AdminApiClient, AdminApiErrorInfo, AdminApiResult } from "./admin-api-client";

export interface AdminProfileResponse {
  initialized: boolean;
  profile: AdminProfileDto | null;
}

export interface AdminProfileMutationResponse {
  profile: AdminProfileDto;
}

export interface AdminSeoSettingsDto {
  canonicalBaseUrl: string;
  seoTitle: string;
  seoDescription: string;
  ogImageMediaId: string | null;
  socialLinks: SocialLinksInput;
}

export interface AdminSeoResponse {
  initialized: boolean;
  seo: AdminSeoSettingsDto;
}

export interface AdminSeoMutationResponse {
  seo: AdminSeoSettingsDto;
}

export interface AdminSkillCategoryGroup {
  category: string;
  skills: SkillDto[];
}

export interface AdminSkillsListResponse {
  skills: SkillDto[];
  categories: AdminSkillCategoryGroup[];
}

export interface AdminSkillMutationResponse {
  skill: SkillDto;
}

export interface AdminSkillsReorderResponse {
  skills: SkillDto[];
}

export interface AdminDeleteResponse {
  ok: true;
  id: string;
}

export interface AdminMediaListResponse {
  media: AdminMediaAssetDto[];
}

export interface AdminMediaMutationResponse {
  media: AdminMediaAssetDto;
}

export interface AdminProjectsListResponse {
  projects: AdminProjectDto[];
}

export interface AdminProjectMutationResponse {
  project: AdminProjectDto;
}

export interface AdminContactSummaryResponse {
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  unreadCount: number;
}

export interface AdminContactMessageMutationResponse {
  message: ContactMessageDto;
}

export interface AdminCloudDemoEntryMutationResponse {
  entry: CloudDemoEntryDto;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAdminProfileResponse(payload: unknown): payload is AdminProfileResponse {
  return (
    isObject(payload) &&
    typeof payload.initialized === "boolean" &&
    (payload.profile === null || isObject(payload.profile))
  );
}

function isAdminProfileMutationResponse(payload: unknown): payload is AdminProfileMutationResponse {
  return isObject(payload) && isObject(payload.profile) && typeof payload.profile.id === "string";
}

function isAdminSeoSettings(value: unknown): value is AdminSeoSettingsDto {
  return (
    isObject(value) &&
    typeof value.canonicalBaseUrl === "string" &&
    typeof value.seoTitle === "string" &&
    typeof value.seoDescription === "string" &&
    (value.ogImageMediaId === null || typeof value.ogImageMediaId === "string") &&
    isObject(value.socialLinks)
  );
}

function isAdminSeoResponse(payload: unknown): payload is AdminSeoResponse {
  return (
    isObject(payload) && typeof payload.initialized === "boolean" && isAdminSeoSettings(payload.seo)
  );
}

function isAdminSeoMutationResponse(payload: unknown): payload is AdminSeoMutationResponse {
  return isObject(payload) && isAdminSeoSettings(payload.seo);
}

function isAdminSkillsListResponse(payload: unknown): payload is AdminSkillsListResponse {
  return isObject(payload) && Array.isArray(payload.skills) && Array.isArray(payload.categories);
}

function isAdminSkillMutationResponse(payload: unknown): payload is AdminSkillMutationResponse {
  return isObject(payload) && isObject(payload.skill) && typeof payload.skill.id === "string";
}

function isAdminSkillsReorderResponse(payload: unknown): payload is AdminSkillsReorderResponse {
  return isObject(payload) && Array.isArray(payload.skills);
}

function isAdminDeleteResponse(payload: unknown): payload is AdminDeleteResponse {
  return isObject(payload) && payload.ok === true && typeof payload.id === "string";
}

function isAdminMediaListResponse(payload: unknown): payload is AdminMediaListResponse {
  return isObject(payload) && Array.isArray(payload.media);
}

function isAdminMediaMutationResponse(payload: unknown): payload is AdminMediaMutationResponse {
  return isObject(payload) && isObject(payload.media) && typeof payload.media.id === "string";
}

function isAdminProjectsListResponse(payload: unknown): payload is AdminProjectsListResponse {
  return isObject(payload) && Array.isArray(payload.projects);
}

function isAdminProjectMutationResponse(payload: unknown): payload is AdminProjectMutationResponse {
  return isObject(payload) && isObject(payload.project) && typeof payload.project.id === "string";
}

function isAdminContactSummaryResponse(payload: unknown): payload is AdminContactSummaryResponse {
  return (
    isObject(payload) &&
    typeof payload.unreadCount === "number" &&
    isObject(payload.pagination) &&
    typeof payload.pagination.total === "number"
  );
}

function isPaginatedContactMessagesDto(payload: unknown): payload is PaginatedContactMessagesDto {
  return (
    isAdminContactSummaryResponse(payload) &&
    Array.isArray((payload as { messages?: unknown }).messages)
  );
}

function isAdminContactMessageMutationResponse(
  payload: unknown,
): payload is AdminContactMessageMutationResponse {
  return isObject(payload) && isObject(payload.message) && typeof payload.message.id === "string";
}

function isCloudDemoStatusResponse(payload: unknown): payload is CloudDemoStatusResponse {
  return cloudDemoStatusResponseSchema.safeParse(payload).success;
}

function isPaginatedCloudDemoEntriesDto(payload: unknown): payload is PaginatedCloudDemoEntriesDto {
  return (
    isObject(payload) &&
    Array.isArray(payload.entries) &&
    isObject(payload.pagination) &&
    typeof payload.pagination.total === "number"
  );
}

function isAdminCloudDemoEntryMutationResponse(
  payload: unknown,
): payload is AdminCloudDemoEntryMutationResponse {
  return isObject(payload) && isObject(payload.entry) && typeof payload.entry.id === "string";
}

export function fetchAdminProfile(
  client: AdminApiClient,
): Promise<AdminApiResult<AdminProfileResponse>> {
  return client.get<AdminProfileResponse>("/api/admin/profile", {
    validate: isAdminProfileResponse,
  });
}

export function upsertAdminProfile(
  client: AdminApiClient,
  input: UpsertProfileInput,
): Promise<AdminApiResult<AdminProfileMutationResponse>> {
  return client.put<AdminProfileMutationResponse>("/api/admin/profile", input, {
    validate: isAdminProfileMutationResponse,
  });
}

export function patchAdminProfile(
  client: AdminApiClient,
  input: PatchProfileInput,
): Promise<AdminApiResult<AdminProfileMutationResponse>> {
  return client.patch<AdminProfileMutationResponse>("/api/admin/profile", input, {
    validate: isAdminProfileMutationResponse,
  });
}

export function fetchAdminSeo(client: AdminApiClient): Promise<AdminApiResult<AdminSeoResponse>> {
  return client.get<AdminSeoResponse>("/api/admin/seo", {
    validate: isAdminSeoResponse,
  });
}

export function updateAdminSeo(
  client: AdminApiClient,
  input: UpdateSeoInput,
): Promise<AdminApiResult<AdminSeoMutationResponse>> {
  return client.patch<AdminSeoMutationResponse>("/api/admin/seo", input, {
    validate: isAdminSeoMutationResponse,
  });
}

export function fetchAdminSkills(
  client: AdminApiClient,
): Promise<AdminApiResult<AdminSkillsListResponse>> {
  return client.get<AdminSkillsListResponse>("/api/admin/skills", {
    validate: isAdminSkillsListResponse,
  });
}

export function createAdminSkill(
  client: AdminApiClient,
  input: CreateSkillInput,
): Promise<AdminApiResult<AdminSkillMutationResponse>> {
  return client.post<AdminSkillMutationResponse>("/api/admin/skills", input, {
    validate: isAdminSkillMutationResponse,
  });
}

export function updateAdminSkill(
  client: AdminApiClient,
  id: string,
  input: UpdateSkillInput,
): Promise<AdminApiResult<AdminSkillMutationResponse>> {
  return client.patch<AdminSkillMutationResponse>(
    `/api/admin/skills/${encodeURIComponent(id)}`,
    input,
    {
      validate: isAdminSkillMutationResponse,
    },
  );
}

export function reorderAdminSkills(
  client: AdminApiClient,
  input: ReorderSkillsInput,
): Promise<AdminApiResult<AdminSkillsReorderResponse>> {
  return client.put<AdminSkillsReorderResponse>("/api/admin/skills/reorder", input, {
    validate: isAdminSkillsReorderResponse,
  });
}

export function deleteAdminSkill(
  client: AdminApiClient,
  id: string,
): Promise<AdminApiResult<AdminDeleteResponse>> {
  return client.delete<AdminDeleteResponse>(`/api/admin/skills/${encodeURIComponent(id)}`, {
    validate: isAdminDeleteResponse,
  });
}

export function fetchAdminMediaList(
  client: AdminApiClient,
  query?: { kind?: MediaKind; projectId?: string },
): Promise<AdminApiResult<AdminMediaListResponse>> {
  const params = new URLSearchParams();
  if (query?.kind) params.set("kind", query.kind);
  if (query?.projectId) params.set("projectId", query.projectId);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return client.get<AdminMediaListResponse>(`/api/admin/media${qs}`, {
    validate: isAdminMediaListResponse,
  });
}

export function uploadAdminMedia(
  client: AdminApiClient,
  file: File,
  fields: UploadMediaFieldsInput = {},
): Promise<AdminApiResult<AdminMediaMutationResponse>> {
  const formData = new FormData();
  formData.append("file", file);
  if (fields.kind) formData.append("kind", fields.kind);
  if (fields.projectId) formData.append("projectId", fields.projectId);
  if (fields.altText !== undefined && fields.altText.trim().length > 0) {
    formData.append("altText", fields.altText.trim());
  }
  if (fields.caption !== undefined && fields.caption.trim().length > 0) {
    formData.append("caption", fields.caption.trim());
  }
  if (fields.sortOrder !== undefined) {
    formData.append("sortOrder", String(fields.sortOrder));
  }
  return client.post<AdminMediaMutationResponse>("/api/admin/media/upload", formData, {
    validate: isAdminMediaMutationResponse,
  });
}

export function updateAdminMediaMetadata(
  client: AdminApiClient,
  id: string,
  input: UpdateMediaMetadataInput,
): Promise<AdminApiResult<AdminMediaMutationResponse>> {
  return client.patch<AdminMediaMutationResponse>(
    `/api/admin/media/${encodeURIComponent(id)}`,
    input,
    {
      validate: isAdminMediaMutationResponse,
    },
  );
}

export function uploadAdminCv(
  client: AdminApiClient,
  file: File,
): Promise<AdminApiResult<AdminMediaMutationResponse>> {
  const formData = new FormData();
  formData.append("file", file);
  return client.post<AdminMediaMutationResponse>("/api/admin/media/cv", formData, {
    validate: isAdminMediaMutationResponse,
  });
}

export function deleteAdminMedia(
  client: AdminApiClient,
  id: string,
): Promise<AdminApiResult<AdminDeleteResponse>> {
  return client.delete<AdminDeleteResponse>(`/api/admin/media/${encodeURIComponent(id)}`, {
    validate: isAdminDeleteResponse,
  });
}

export function fetchAdminProjectsSummary(
  client: AdminApiClient,
  query?: { status?: ProjectStatus },
): Promise<AdminApiResult<AdminProjectsListResponse>> {
  const qs = query?.status ? `?status=${encodeURIComponent(query.status)}` : "";
  return client.get<AdminProjectsListResponse>(`/api/admin/projects${qs}`, {
    validate: isAdminProjectsListResponse,
  });
}

export function createAdminProject(
  client: AdminApiClient,
  input: CreateProjectInput,
): Promise<AdminApiResult<AdminProjectMutationResponse>> {
  return client.post<AdminProjectMutationResponse>("/api/admin/projects", input, {
    validate: isAdminProjectMutationResponse,
  });
}

export function updateAdminProject(
  client: AdminApiClient,
  id: string,
  input: UpdateProjectInput,
): Promise<AdminApiResult<AdminProjectMutationResponse>> {
  return client.patch<AdminProjectMutationResponse>(
    `/api/admin/projects/${encodeURIComponent(id)}`,
    input,
    {
      validate: isAdminProjectMutationResponse,
    },
  );
}

export function associateAdminProjectMedia(
  client: AdminApiClient,
  id: string,
  input: AssociateProjectMediaInput,
): Promise<AdminApiResult<AdminProjectMutationResponse>> {
  return client.put<AdminProjectMutationResponse>(
    `/api/admin/projects/${encodeURIComponent(id)}/media`,
    input,
    {
      validate: isAdminProjectMutationResponse,
    },
  );
}

export function deleteAdminProject(
  client: AdminApiClient,
  id: string,
): Promise<AdminApiResult<AdminDeleteResponse>> {
  return client.delete<AdminDeleteResponse>(`/api/admin/projects/${encodeURIComponent(id)}`, {
    validate: isAdminDeleteResponse,
  });
}

export function fetchAdminContactSummary(
  client: AdminApiClient,
): Promise<AdminApiResult<AdminContactSummaryResponse>> {
  return client.get<AdminContactSummaryResponse>("/api/admin/contact?limit=1", {
    validate: isAdminContactSummaryResponse,
  });
}

export function fetchAdminContactMessages(
  client: AdminApiClient,
  query: { isRead?: boolean; page?: number; limit?: number } = {},
): Promise<AdminApiResult<PaginatedContactMessagesDto>> {
  const params = new URLSearchParams();
  if (query.isRead !== undefined) params.set("isRead", String(query.isRead));
  if (query.page !== undefined) params.set("page", String(query.page));
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  const qs = params.toString() ? `?${params.toString()}` : "";
  return client.get<PaginatedContactMessagesDto>(`/api/admin/contact${qs}`, {
    validate: isPaginatedContactMessagesDto,
  });
}

export function updateAdminContactReadState(
  client: AdminApiClient,
  id: string,
  isRead: boolean,
): Promise<AdminApiResult<AdminContactMessageMutationResponse>> {
  return client.patch<AdminContactMessageMutationResponse>(
    `/api/admin/contact/${encodeURIComponent(id)}`,
    { isRead },
    {
      validate: isAdminContactMessageMutationResponse,
    },
  );
}

export function deleteAdminContactMessage(
  client: AdminApiClient,
  id: string,
): Promise<AdminApiResult<AdminDeleteResponse>> {
  return client.delete<AdminDeleteResponse>(`/api/admin/contact/${encodeURIComponent(id)}`, {
    validate: isAdminDeleteResponse,
  });
}

export function fetchAdminCloudDemoStatus(
  client: AdminApiClient,
): Promise<AdminApiResult<CloudDemoStatusResponse>> {
  return client.get<CloudDemoStatusResponse>("/api/admin/cloud-demo/status", {
    validate: isCloudDemoStatusResponse,
  });
}

export function fetchAdminCloudDemoEntries(
  client: AdminApiClient,
  query: { page?: number; limit?: number; category?: string } = {},
): Promise<AdminApiResult<PaginatedCloudDemoEntriesDto>> {
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set("page", String(query.page));
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.category && query.category.trim().length > 0) {
    params.set("category", query.category.trim());
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  return client.get<PaginatedCloudDemoEntriesDto>(`/api/admin/cloud-demo/entries${qs}`, {
    validate: isPaginatedCloudDemoEntriesDto,
  });
}

export function createAdminCloudDemoEntry(
  client: AdminApiClient,
  input: CreateCloudDemoEntryInput,
): Promise<AdminApiResult<AdminCloudDemoEntryMutationResponse>> {
  return client.post<AdminCloudDemoEntryMutationResponse>("/api/admin/cloud-demo/entries", input, {
    validate: isAdminCloudDemoEntryMutationResponse,
  });
}

export function updateAdminCloudDemoEntry(
  client: AdminApiClient,
  id: string,
  input: UpdateCloudDemoEntryInput,
): Promise<AdminApiResult<AdminCloudDemoEntryMutationResponse>> {
  return client.patch<AdminCloudDemoEntryMutationResponse>(
    `/api/admin/cloud-demo/entries/${encodeURIComponent(id)}`,
    input,
    {
      validate: isAdminCloudDemoEntryMutationResponse,
    },
  );
}

export function deleteAdminCloudDemoEntry(
  client: AdminApiClient,
  id: string,
): Promise<AdminApiResult<AdminDeleteResponse>> {
  return client.delete<AdminDeleteResponse>(
    `/api/admin/cloud-demo/entries/${encodeURIComponent(id)}`,
    {
      validate: isAdminDeleteResponse,
    },
  );
}

/**
 * Formats AdminApiErrorInfo into clear, safe user-facing copy while distinguishing
 * CSRF token errors, origin rejections, rate limits, and network failures.
 */
export function formatAdminErrorMessage(error: AdminApiErrorInfo, fallback: string): string {
  if (error.status === 0) {
    return error.message;
  }
  if (error.status === 403) {
    if (error.code === "CSRF_INVALID") {
      return "Security token verification failed. Reload the page and try again.";
    }
    if (error.code === "ORIGIN_NOT_ALLOWED") {
      return "Request origin was rejected by the server. Reload the page from the portfolio domain.";
    }
    return "You do not have permission to complete this action.";
  }
  if (error.status === 429) {
    const wait =
      error.retryAfterSeconds && error.retryAfterSeconds > 0
        ? error.retryAfterSeconds >= 60
          ? ` Please wait about ${Math.ceil(error.retryAfterSeconds / 60)} minute(s) before trying again.`
          : ` Please wait ${error.retryAfterSeconds} second(s) before trying again.`
        : " Please wait a moment before trying again.";
    return `Too many requests were sent recently.${wait}`;
  }
  if (error.status >= 500) {
    return error.message;
  }
  return error.message || fallback;
}

export function formatUtcDateTime(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return parsed.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

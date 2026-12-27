export type RoleName = "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";

export type CmsPermission =
  | "cms:read"
  | "cms:write"
  | "cms:publish"
  | "cms:delete"
  | "profile:write"
  | "cv:write"
  | "media:read"
  | "media:write"
  | "media:delete"
  | "inbox:read"
  | "inbox:write"
  | "inbox:delete";

export type PublicationStatus = "draft" | "published";
export type EducationEntryType = "degree" | "course" | "certification" | "award";
export type MessageStatus = "new" | "read" | "replied" | "archived";

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  roles: RoleName[];
}

export interface CmsOverviewCounts {
  projects: { total: number; published: number; draft: number };
  projectCategories: number;
  skills: number;
  experienceEntries: { total: number; published: number; draft: number };
  educationEntries: { total: number; published: number; draft: number };
  hasPrimaryCv: boolean;
  hasSiteProfile: boolean;
  contactMessages: { total: number; newCount: number };
}

export interface CmsOverviewResponse {
  user: AdminUser;
  permissions: CmsPermission[];
  counts: CmsOverviewCounts;
}

export interface ProjectCategoryDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface SkillDto {
  id: string;
  slug: string;
  name: string;
  groupName: string | null;
  sortOrder: number;
}

export interface ProjectAssetDto {
  id: string;
  projectId: string;
  kind: "image" | "video";
  title: string | null;
  altText: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  isCover: boolean;
  sortOrder: number;
}

export interface ProjectPresentationDto {
  id: string;
  projectId: string;
  title: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  allowDownload: boolean;
  sortOrder: number;
}

export interface ProjectDto {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  categoryId: string | null;
  publicationStatus: PublicationStatus;
  publishedAt: string | null;
  githubUrl: string | null;
  liveDemoUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  featured: boolean;
  sortOrder: number;
  category: Pick<ProjectCategoryDto, "id" | "slug" | "name"> | null;
  skills: Array<Pick<SkillDto, "id" | "slug" | "name" | "groupName">>;
  assets: ProjectAssetDto[];
  presentations: ProjectPresentationDto[];
}

export interface ExperienceDto {
  id: string;
  roleTitle: string;
  organization: string;
  location: string | null;
  summary: string;
  startDate: string;
  endDate: string | null;
  publicationStatus: PublicationStatus;
  sortOrder: number;
}

export interface SupportingDocumentDto {
  id: string;
  educationEntryId: string;
  title: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sortOrder: number;
}

export interface EducationDto {
  id: string;
  entryType: EducationEntryType;
  title: string;
  institution: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  credentialUrl: string | null;
  publicationStatus: PublicationStatus;
  sortOrder: number;
  supportingDocuments: SupportingDocumentDto[];
}

export interface SiteProfileDto {
  siteTitle: string;
  headline: string;
  intro: string;
  aboutHeading: string;
  aboutBio: string;
  defaultSeoDescription: string;
  githubUrl: string | null;
  linkedinUrl: string | null;
  contactEmail: string | null;
  updatedAt: string;
}

export interface PrimaryCvDto {
  title: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  updatedAt: string;
}

export interface ContactMessageDto {
  id: string;
  senderName: string;
  senderEmail: string;
  subject: string | null;
  body: string;
  messageStatus: MessageStatus;
  createdAt: string;
  updatedAt: string;
}

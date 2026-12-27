/**
 * Typed domain error for Admin CMS operations mapped cleanly to HTTP status codes
 * without exposing raw SQL queries or internal storage details.
 */
export class CmsError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "CmsError";
    this.statusCode = statusCode;
    this.code = code;
  }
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

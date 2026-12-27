import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import {
  AuthError,
  createRequireAuth,
  getPermissionsForRoles,
  hasPermission,
  requirePermission,
  type JwtConfig,
} from "../auth/index.js";
import type { PrivateMediaStorage } from "../media/index.js";
import {
  createEducationEntry,
  createExperienceEntry,
  createProject,
  createProjectCategory,
  createSkill,
  deleteEducationEntry,
  deleteExperienceEntry,
  deleteProject,
  deleteProjectCategory,
  deleteSkill,
  getCmsOverview,
  getEducationEntryById,
  getExperienceEntryById,
  getPrimaryCvMetadata,
  getProjectById,
  getSiteProfile,
  listEducationEntries,
  listExperienceEntries,
  listProjectCategories,
  listProjects,
  listSkills,
  setProjectPublicationStatus,
  updateEducationEntry,
  updateExperienceEntry,
  updateProject,
  updateProjectCategory,
  updateSkill,
  upsertSiteProfile,
} from "./service.js";
import { CmsError } from "./types.js";
import {
  createEducationSchema,
  createExperienceSchema,
  createProjectCategorySchema,
  createProjectSchema,
  createSkillSchema,
  parseBody,
  parseUuidParam,
  statusFilterQuerySchema,
  updateEducationSchema,
  updateExperienceSchema,
  updateProjectCategorySchema,
  updateProjectSchema,
  updateSkillSchema,
  upsertSiteProfileSchema,
} from "./validation.js";

export interface CmsRoutesOptions {
  jwtConfig: JwtConfig;
  mediaStorage: PrivateMediaStorage;
}

function assertPublishPermissionIfNeeded(
  request: FastifyRequest,
  requestedStatus: "draft" | "published" | undefined,
  mode: "create" | "update"
): void {
  if (!request.authUser) {
    throw new AuthError(401, "UNAUTHENTICATED", "Authentication required");
  }
  const needsPublish =
    mode === "create" ? requestedStatus === "published" : requestedStatus !== undefined;

  if (needsPublish && !hasPermission(request.authUser.roles, "cms:publish")) {
    throw new AuthError(
      403,
      "FORBIDDEN",
      "Only OWNER and ADMIN roles may publish or change publication status"
    );
  }
}

/**
 * Authoritative Admin CMS REST API mounted under `/api/admin`.
 * Every endpoint verifies JWT + DB roles via `requireAuth` and enforces granular
 * v1 RBAC (`cms:read`, `cms:write`, `cms:publish`, `cms:delete`).
 */
export const cmsRoutes: FastifyPluginAsync<CmsRoutesOptions> = async (app, options) => {
  const { jwtConfig, mediaStorage } = options;
  const requireAuth = createRequireAuth(jwtConfig);
  const canRead = [requireAuth, requirePermission("cms:read")];
  const canWrite = [requireAuth, requirePermission("cms:write")];
  const canPublish = [requireAuth, requirePermission("cms:publish")];
  const canDelete = [requireAuth, requirePermission("cms:delete")];
  const canWriteProfile = [requireAuth, requirePermission("profile:write")];

  // Enforce no-store caching and noindex directives on all admin CMS API responses.
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("Cache-Control", "private, no-store");
    reply.header("Pragma", "no-cache");
    reply.header("X-Robots-Tag", "noindex, nofollow");
    return payload;
  });

  // =========================================================================
  // Overview & Effective Permissions
  // =========================================================================

  app.get("/overview", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const counts = await getCmsOverview(app.db);
    return reply.code(200).send({
      user: request.authUser,
      permissions: getPermissionsForRoles(request.authUser!.roles),
      counts,
    });
  });

  // =========================================================================
  // Project Categories
  // =========================================================================

  app.get("/project-categories", { preHandler: canRead }, async (_request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const categories = await listProjectCategories(app.db);
    return reply.code(200).send({ categories });
  });

  app.post("/project-categories", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const body = parseBody(createProjectCategorySchema, request.body);
    const category = await createProjectCategory(app.db, body);
    return reply.code(201).send({ category });
  });

  app.patch("/project-categories/:id", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const body = parseBody(updateProjectCategorySchema, request.body);
    const category = await updateProjectCategory(app.db, id, body);
    if (!category) return reply.code(404).send({ error: "Project category not found" });
    return reply.code(200).send({ category });
  });

  app.delete("/project-categories/:id", { preHandler: canDelete }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const deleted = await deleteProjectCategory(app.db, id);
    if (!deleted) return reply.code(404).send({ error: "Project category not found" });
    return reply.code(200).send({ status: "deleted" });
  });

  // =========================================================================
  // Skills
  // =========================================================================

  app.get("/skills", { preHandler: canRead }, async (_request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const items = await listSkills(app.db);
    return reply.code(200).send({ skills: items });
  });

  app.post("/skills", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const body = parseBody(createSkillSchema, request.body);
    const skill = await createSkill(app.db, body);
    return reply.code(201).send({ skill });
  });

  app.patch("/skills/:id", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const body = parseBody(updateSkillSchema, request.body);
    const skill = await updateSkill(app.db, id, body);
    if (!skill) return reply.code(404).send({ error: "Skill not found" });
    return reply.code(200).send({ skill });
  });

  app.delete("/skills/:id", { preHandler: canDelete }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const deleted = await deleteSkill(app.db, id);
    if (!deleted) return reply.code(404).send({ error: "Skill not found" });
    return reply.code(200).send({ status: "deleted" });
  });

  // =========================================================================
  // Projects
  // =========================================================================

  app.get("/projects", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const query = statusFilterQuerySchema.safeParse(request.query);
    if (!query.success) throw new CmsError(400, "INVALID_QUERY", "Invalid status filter");
    const items = await listProjects(app.db, { status: query.data.status });
    return reply.code(200).send({ projects: items });
  });

  app.get("/projects/:id", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const project = await getProjectById(app.db, id);
    if (!project) return reply.code(404).send({ error: "Project not found" });
    return reply.code(200).send({ project });
  });

  app.post("/projects", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const body = parseBody(createProjectSchema, request.body);
    assertPublishPermissionIfNeeded(request, body.publicationStatus, "create");
    const project = await createProject(app.db, body);
    return reply.code(201).send({ project });
  });

  app.patch("/projects/:id", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const body = parseBody(updateProjectSchema, request.body);
    assertPublishPermissionIfNeeded(request, body.publicationStatus, "update");
    const project = await updateProject(app.db, id, body);
    if (!project) return reply.code(404).send({ error: "Project not found" });
    return reply.code(200).send({ project });
  });

  app.post("/projects/:id/publish", { preHandler: canPublish }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const project = await setProjectPublicationStatus(app.db, id, "published");
    if (!project) return reply.code(404).send({ error: "Project not found" });
    return reply.code(200).send({ project });
  });

  app.post("/projects/:id/unpublish", { preHandler: canPublish }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const project = await setProjectPublicationStatus(app.db, id, "draft");
    if (!project) return reply.code(404).send({ error: "Project not found" });
    return reply.code(200).send({ project });
  });

  app.delete("/projects/:id", { preHandler: canDelete }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const deleted = await deleteProject(app.db, mediaStorage, id, request.log);
    if (!deleted) return reply.code(404).send({ error: "Project not found" });
    return reply.code(200).send({ status: "deleted" });
  });

  // =========================================================================
  // Experience Entries
  // =========================================================================

  app.get("/experience", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const query = statusFilterQuerySchema.safeParse(request.query);
    if (!query.success) throw new CmsError(400, "INVALID_QUERY", "Invalid status filter");
    const entries = await listExperienceEntries(app.db, { status: query.data.status });
    return reply.code(200).send({ entries });
  });

  app.get("/experience/:id", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const entry = await getExperienceEntryById(app.db, id);
    if (!entry) return reply.code(404).send({ error: "Experience entry not found" });
    return reply.code(200).send({ entry });
  });

  app.post("/experience", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const body = parseBody(createExperienceSchema, request.body);
    assertPublishPermissionIfNeeded(request, body.publicationStatus, "create");
    const entry = await createExperienceEntry(app.db, body);
    return reply.code(201).send({ entry });
  });

  app.patch("/experience/:id", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const body = parseBody(updateExperienceSchema, request.body);
    assertPublishPermissionIfNeeded(request, body.publicationStatus, "update");
    const entry = await updateExperienceEntry(app.db, id, body);
    if (!entry) return reply.code(404).send({ error: "Experience entry not found" });
    return reply.code(200).send({ entry });
  });

  app.post("/experience/:id/publish", { preHandler: canPublish }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const entry = await updateExperienceEntry(app.db, id, { publicationStatus: "published" });
    if (!entry) return reply.code(404).send({ error: "Experience entry not found" });
    return reply.code(200).send({ entry });
  });

  app.post("/experience/:id/unpublish", { preHandler: canPublish }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const entry = await updateExperienceEntry(app.db, id, { publicationStatus: "draft" });
    if (!entry) return reply.code(404).send({ error: "Experience entry not found" });
    return reply.code(200).send({ entry });
  });

  app.delete("/experience/:id", { preHandler: canDelete }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const deleted = await deleteExperienceEntry(app.db, id);
    if (!deleted) return reply.code(404).send({ error: "Experience entry not found" });
    return reply.code(200).send({ status: "deleted" });
  });

  // =========================================================================
  // Education Entries
  // =========================================================================

  app.get("/education", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const query = statusFilterQuerySchema.safeParse(request.query);
    if (!query.success) throw new CmsError(400, "INVALID_QUERY", "Invalid status filter");
    const entries = await listEducationEntries(app.db, { status: query.data.status });
    return reply.code(200).send({ entries });
  });

  app.get("/education/:id", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const entry = await getEducationEntryById(app.db, id);
    if (!entry) return reply.code(404).send({ error: "Education entry not found" });
    return reply.code(200).send({ entry });
  });

  app.post("/education", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const body = parseBody(createEducationSchema, request.body);
    assertPublishPermissionIfNeeded(request, body.publicationStatus, "create");
    const entry = await createEducationEntry(app.db, body);
    return reply.code(201).send({ entry });
  });

  app.patch("/education/:id", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const body = parseBody(updateEducationSchema, request.body);
    assertPublishPermissionIfNeeded(request, body.publicationStatus, "update");
    const entry = await updateEducationEntry(app.db, id, body);
    if (!entry) return reply.code(404).send({ error: "Education entry not found" });
    return reply.code(200).send({ entry });
  });

  app.post("/education/:id/publish", { preHandler: canPublish }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const entry = await updateEducationEntry(app.db, id, { publicationStatus: "published" });
    if (!entry) return reply.code(404).send({ error: "Education entry not found" });
    return reply.code(200).send({ entry });
  });

  app.post("/education/:id/unpublish", { preHandler: canPublish }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const entry = await updateEducationEntry(app.db, id, { publicationStatus: "draft" });
    if (!entry) return reply.code(404).send({ error: "Education entry not found" });
    return reply.code(200).send({ entry });
  });

  app.delete("/education/:id", { preHandler: canDelete }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const id = parseUuidParam(request.params);
    const deleted = await deleteEducationEntry(app.db, mediaStorage, id, request.log);
    if (!deleted) return reply.code(404).send({ error: "Education entry not found" });
    return reply.code(200).send({ status: "deleted" });
  });

  // =========================================================================
  // Singletons: Site Profile & Primary CV Metadata
  // =========================================================================

  app.get("/site-profile", { preHandler: canRead }, async (_request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const profile = await getSiteProfile(app.db);
    return reply.code(200).send({ siteProfile: profile });
  });

  app.put("/site-profile", { preHandler: canWriteProfile }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const body = parseBody(upsertSiteProfileSchema, request.body);
    const profile = await upsertSiteProfile(app.db, body);
    return reply.code(200).send({ siteProfile: profile });
  });

  app.get("/primary-cv", { preHandler: canRead }, async (_request, reply) => {
    if (!app.db) throw new CmsError(503, "CMS_UNAVAILABLE", "CMS service unavailable");
    const cv = await getPrimaryCvMetadata(app.db);
    return reply.code(200).send({ primaryCv: cv });
  });
};

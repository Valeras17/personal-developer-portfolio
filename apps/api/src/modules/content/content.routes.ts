import { Router, type RequestHandler } from "express";
import { createContentController } from "./content.controller.js";
import type { ContentService } from "./content.service.js";

export function createPublicContentRouter(contentService: ContentService): Router {
  const router = Router();
  const controller = createContentController(contentService);

  router.get("/profile", controller.getPublicProfile);
  router.get("/about", controller.getPublicAbout);
  router.get("/seo", controller.getPublicSeo);
  router.get("/skills", controller.listPublicSkills);

  return router;
}

export interface AdminContentRouterDeps {
  contentService: ContentService;
  requireOwnerAuth: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createAdminContentRouter(deps: AdminContentRouterDeps): Router {
  const router = Router();
  const controller = createContentController(deps.contentService);

  router.use(deps.requireOwnerAuth);

  router.get("/profile", controller.getAdminProfile);
  router.put("/profile", deps.requireCsrf, controller.upsertProfile);
  router.patch("/profile", deps.requireCsrf, controller.patchProfile);

  router.get("/seo", controller.getAdminSeo);
  router.patch("/seo", deps.requireCsrf, controller.updateSeo);

  router.get("/skills", controller.listAdminSkills);
  router.post("/skills", deps.requireCsrf, controller.createSkill);
  router.put("/skills/reorder", deps.requireCsrf, controller.reorderSkills);
  router.patch("/skills/:id", deps.requireCsrf, controller.updateSkill);
  router.delete("/skills/:id", deps.requireCsrf, controller.deleteSkill);

  return router;
}

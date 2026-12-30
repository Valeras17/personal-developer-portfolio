import { Router, type RequestHandler } from "express";
import { createProjectsController } from "./projects.controller.js";
import type { ProjectsService } from "./projects.service.js";

export function createPublicProjectsRouter(projectsService: ProjectsService): Router {
  const router = Router();
  const controller = createProjectsController(projectsService);

  router.get("/", controller.listPublic);
  router.get("/:slug", controller.getPublicBySlug);

  return router;
}

export interface AdminProjectsRouterDeps {
  projectsService: ProjectsService;
  requireOwnerAuth: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createAdminProjectsRouter(deps: AdminProjectsRouterDeps): Router {
  const router = Router();
  const controller = createProjectsController(deps.projectsService);

  router.use(deps.requireOwnerAuth);

  router.get("/", controller.listAdmin);
  router.post("/", deps.requireCsrf, controller.create);
  router.get("/:id", controller.getAdminById);
  router.patch("/:id", deps.requireCsrf, controller.update);
  router.put("/:id/media", deps.requireCsrf, controller.associateMedia);
  router.delete("/:id", deps.requireCsrf, controller.delete);

  return router;
}

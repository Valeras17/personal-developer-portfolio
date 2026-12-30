import { Router, type RequestHandler } from "express";
import { createCloudDemoController } from "./cloud-demo.controller.js";
import type { CloudDemoService } from "./cloud-demo.service.js";

export interface AdminCloudDemoRouterDeps {
  cloudDemoService: CloudDemoService;
  requireOwnerAuth: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createAdminCloudDemoRouter(deps: AdminCloudDemoRouterDeps): Router {
  const router = Router();
  const controller = createCloudDemoController(deps.cloudDemoService);

  router.use(deps.requireOwnerAuth);

  router.get("/status", controller.getStatus);
  router.get("/entries", controller.listEntries);
  router.get("/entries/:id", controller.getEntryById);
  router.post("/entries", deps.requireCsrf, controller.createEntry);
  router.patch("/entries/:id", deps.requireCsrf, controller.updateEntry);
  router.delete("/entries/:id", deps.requireCsrf, controller.deleteEntry);

  return router;
}

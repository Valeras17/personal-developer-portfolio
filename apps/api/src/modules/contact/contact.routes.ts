import { Router, type RequestHandler } from "express";
import type { ApiConfig } from "../../config/env.js";
import { createOriginGuard } from "../../middleware/csrf.middleware.js";
import { createContactRateLimiter } from "../../middleware/rate-limit.middleware.js";
import { createContactController } from "./contact.controller.js";
import type { ContactService } from "./contact.service.js";

export interface PublicContactRouterDeps {
  config: ApiConfig;
  contactService: ContactService;
}

export function createPublicContactRouter(deps: PublicContactRouterDeps): Router {
  const router = Router();
  const controller = createContactController(deps.contactService);
  const contactRateLimiter = createContactRateLimiter(deps.config);
  const originGuard = createOriginGuard(deps.config.allowedOrigins);

  router.post("/", contactRateLimiter, originGuard, controller.submitPublic);

  return router;
}

export interface AdminContactRouterDeps {
  contactService: ContactService;
  requireOwnerAuth: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createAdminContactRouter(deps: AdminContactRouterDeps): Router {
  const router = Router();
  const controller = createContactController(deps.contactService);

  router.use(deps.requireOwnerAuth);

  router.get("/", controller.listAdmin);
  router.get("/:id", controller.getAdminById);
  router.patch("/:id", deps.requireCsrf, controller.updateReadState);
  router.delete("/:id", deps.requireCsrf, controller.delete);

  return router;
}

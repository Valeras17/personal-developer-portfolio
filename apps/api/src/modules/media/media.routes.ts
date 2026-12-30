import { Router, type RequestHandler } from "express";
import type { SessionService } from "../auth/session.service.js";
import { createMediaController } from "./media.controller.js";
import type { MediaService } from "./media.service.js";
import type { LocalMediaStorageService } from "./storage.service.js";
import { createSingleFileUploadMiddleware } from "./upload.middleware.js";

export interface PublicMediaRouterDeps {
  mediaService: MediaService;
  storage: LocalMediaStorageService;
  sessionService: SessionService;
  sessionCookieName: string;
}

export function createPublicMediaRouter(deps: PublicMediaRouterDeps): Router {
  const router = Router();
  const controller = createMediaController(deps);

  router.get("/:id", controller.deliver);
  router.head("/:id", controller.deliver);

  return router;
}

export interface AdminMediaRouterDeps extends PublicMediaRouterDeps {
  requireOwnerAuth: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createAdminMediaRouter(deps: AdminMediaRouterDeps): Router {
  const router = Router();
  const controller = createMediaController(deps);

  const generalUpload = createSingleFileUploadMiddleware({
    storage: deps.storage,
    maxUploadBytes: deps.mediaService.getMaxUploadBytes(),
  });
  const cvUpload = createSingleFileUploadMiddleware({
    storage: deps.storage,
    maxUploadBytes: deps.mediaService.getMaxDocumentBytes(),
  });

  // Authenticate Owner before any multipart parsing or file writes occur.
  router.use(deps.requireOwnerAuth);

  router.get("/", controller.listAdmin);
  router.get("/:id", controller.getAdminById);
  router.post("/upload", deps.requireCsrf, generalUpload, controller.upload);
  router.post("/cv", deps.requireCsrf, cvUpload, controller.uploadCv);
  router.patch("/:id", deps.requireCsrf, controller.updateMetadata);
  router.delete("/:id", deps.requireCsrf, controller.delete);

  return router;
}

import type { NextFunction, Request, Response } from "express";
import {
  adminProjectsQuerySchema,
  associateProjectMediaSchema,
  createProjectSchema,
  projectSlugParamSchema,
  publicProjectsQuerySchema,
  updateProjectSchema,
  uuidParamSchema,
} from "@portfolio/shared";
import type { ProjectsService } from "./projects.service.js";

export function createProjectsController(projectsService: ProjectsService) {
  return {
    listPublic: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = publicProjectsQuerySchema.parse(req.query);
        const projects = await projectsService.listPublicProjects(query);
        res.status(200).json({ projects });
      } catch (error) {
        next(error);
      }
    },

    getPublicBySlug: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { slug } = projectSlugParamSchema.parse(req.params);
        const project = await projectsService.getPublicProjectBySlug(slug);
        res.status(200).json({ project });
      } catch (error) {
        next(error);
      }
    },

    listAdmin: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = adminProjectsQuerySchema.parse(req.query);
        const projects = await projectsService.listAdminProjects(query);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ projects });
      } catch (error) {
        next(error);
      }
    },

    getAdminById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const project = await projectsService.getAdminProjectById(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ project });
      } catch (error) {
        next(error);
      }
    },

    create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = createProjectSchema.parse(req.body);
        const project = await projectsService.createProject(input);
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json({ project });
      } catch (error) {
        next(error);
      }
    },

    update: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const input = updateProjectSchema.parse(req.body);
        const project = await projectsService.updateProject(id, input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ project });
      } catch (error) {
        next(error);
      }
    },

    associateMedia: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const input = associateProjectMediaSchema.parse(req.body);
        const project = await projectsService.associateMedia(id, input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ project });
      } catch (error) {
        next(error);
      }
    },

    delete: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const deleted = await projectsService.deleteProject(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ ok: true, id: deleted.id });
      } catch (error) {
        next(error);
      }
    },
  };
}

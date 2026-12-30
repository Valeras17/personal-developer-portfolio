import type { NextFunction, Request, Response } from "express";
import {
  createSkillSchema,
  patchProfileSchema,
  reorderSkillsSchema,
  updateSeoSchema,
  updateSkillSchema,
  upsertProfileSchema,
  uuidParamSchema,
} from "@portfolio/shared";
import type { ContentService } from "./content.service.js";

export function createContentController(contentService: ContentService) {
  return {
    getPublicProfile: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await contentService.getPublicProfile();
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    getPublicAbout: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await contentService.getPublicAbout();
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    getPublicSeo: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const seo = await contentService.getPublicSeo();
        res.status(200).json({ seo });
      } catch (error) {
        next(error);
      }
    },

    listPublicSkills: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await contentService.listSkills();
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    getAdminProfile: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        res.setHeader("Cache-Control", "no-store");
        const result = await contentService.getAdminProfile();
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    upsertProfile: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = upsertProfileSchema.parse(req.body);
        const profile = await contentService.upsertProfile(input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ profile });
      } catch (error) {
        next(error);
      }
    },

    patchProfile: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = patchProfileSchema.parse(req.body);
        const profile = await contentService.patchProfile(input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ profile });
      } catch (error) {
        next(error);
      }
    },

    getAdminSeo: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        res.setHeader("Cache-Control", "no-store");
        const result = await contentService.getAdminSeo();
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    updateSeo: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = updateSeoSchema.parse(req.body);
        const seo = await contentService.updateSeo(input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ seo });
      } catch (error) {
        next(error);
      }
    },

    listAdminSkills: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        res.setHeader("Cache-Control", "no-store");
        const result = await contentService.listSkills();
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    createSkill: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = createSkillSchema.parse(req.body);
        const skill = await contentService.createSkill(input);
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json({ skill });
      } catch (error) {
        next(error);
      }
    },

    updateSkill: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const input = updateSkillSchema.parse(req.body);
        const skill = await contentService.updateSkill(id, input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ skill });
      } catch (error) {
        next(error);
      }
    },

    reorderSkills: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = reorderSkillsSchema.parse(req.body);
        const skills = await contentService.reorderSkills(input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ skills });
      } catch (error) {
        next(error);
      }
    },

    deleteSkill: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const deleted = await contentService.deleteSkill(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ ok: true, id: deleted.id });
      } catch (error) {
        next(error);
      }
    },
  };
}

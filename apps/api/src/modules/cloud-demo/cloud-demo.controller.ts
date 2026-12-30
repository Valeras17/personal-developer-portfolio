import type { NextFunction, Request, Response } from "express";
import {
  cloudDemoIdParamSchema,
  createCloudDemoEntrySchema,
  listCloudDemoQuerySchema,
  updateCloudDemoEntrySchema,
} from "@portfolio/shared";
import type { CloudDemoService } from "./cloud-demo.service.js";

export function createCloudDemoController(cloudDemoService: CloudDemoService) {
  return {
    getStatus: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const status = await cloudDemoService.getStatus();
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(status);
      } catch (error) {
        next(error);
      }
    },

    listEntries: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = listCloudDemoQuerySchema.parse(req.query);
        const result = await cloudDemoService.listEntries(query);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    getEntryById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = cloudDemoIdParamSchema.parse(req.params);
        const entry = await cloudDemoService.getEntryById(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ entry });
      } catch (error) {
        next(error);
      }
    },

    createEntry: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = createCloudDemoEntrySchema.parse(req.body);
        const entry = await cloudDemoService.createEntry(input);
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json({ entry });
      } catch (error) {
        next(error);
      }
    },

    updateEntry: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = cloudDemoIdParamSchema.parse(req.params);
        const input = updateCloudDemoEntrySchema.parse(req.body);
        const entry = await cloudDemoService.updateEntry(id, input);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ entry });
      } catch (error) {
        next(error);
      }
    },

    deleteEntry: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = cloudDemoIdParamSchema.parse(req.params);
        const deleted = await cloudDemoService.deleteEntry(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ ok: true, id: deleted.id });
      } catch (error) {
        next(error);
      }
    },
  };
}

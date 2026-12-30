import type { NextFunction, Request, Response } from "express";
import {
  adminContactListQuerySchema,
  contactSubmissionSchema,
  updateContactMessageSchema,
  uuidParamSchema,
} from "@portfolio/shared";
import type { ContactService } from "./contact.service.js";

export function createContactController(contactService: ContactService) {
  return {
    submitPublic: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = contactSubmissionSchema.parse(req.body);
        const result = await contactService.submitPublicMessage(input);

        res.setHeader("Cache-Control", "no-store");
        res.status(result.stored ? 201 : 202).json({
          ok: true,
          message: "Your message has been received.",
        });
      } catch (error) {
        next(error);
      }
    },

    listAdmin: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = adminContactListQuerySchema.parse(req.query);
        const result = await contactService.listAdminMessages(query);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    getAdminById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const message = await contactService.getAdminMessageById(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ message });
      } catch (error) {
        next(error);
      }
    },

    updateReadState: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const input = updateContactMessageSchema.parse(req.body);
        const message = await contactService.updateReadState(id, input.isRead);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ message });
      } catch (error) {
        next(error);
      }
    },

    delete: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const deleted = await contactService.deleteMessage(id);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ ok: true, id: deleted.id });
      } catch (error) {
        next(error);
      }
    },
  };
}

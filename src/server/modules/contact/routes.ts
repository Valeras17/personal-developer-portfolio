import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { createRequireAuth, requirePermission, type JwtConfig } from "../auth/index.js";
import { CmsError } from "../cms/types.js";
import type { ContactRateLimiter } from "./rate-limiter.js";
import {
  createContactMessage,
  deleteContactMessage,
  getContactMessageById,
  listContactMessages,
  updateContactMessageStatus,
} from "./service.js";

const contactSubmitBodySchema = z
  .object({
    senderName: z.string().trim().min(1, "Name is required").max(160),
    senderEmail: z.string().trim().email("Valid email is required").max(254),
    subject: z
      .union([z.string().trim().max(200), z.null()])
      .optional()
      .transform((v) => (v === "" ? null : v)),
    body: z.string().trim().min(10, "Message must be at least 10 characters").max(5000),
    // Hidden anti-spam honeypot field — must stay empty for real visitors.
    website: z.string().max(500).optional(),
  })
  .strict();

const messageStatusEnumSchema = z.enum(["new", "read", "replied", "archived"]);

const listMessagesQuerySchema = z.object({
  status: messageStatusEnumSchema.optional(),
});

const patchMessageStatusSchema = z
  .object({
    messageStatus: messageStatusEnumSchema,
  })
  .strict();

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

export interface ContactPublicRoutesOptions {
  contactRateLimiter: ContactRateLimiter;
}

/**
 * Public `POST /api/contact` endpoint with local built-in anti-spam:
 * strict Zod validation, hidden `website` honeypot field, and bounded per-IP rate limiting.
 */
export const contactPublicRoutes: FastifyPluginAsync<ContactPublicRoutesOptions> = async (
  app,
  options
) => {
  const { contactRateLimiter } = options;

  app.post("/contact", async (request, reply) => {
    if (!app.db) {
      throw new CmsError(503, "CONTACT_UNAVAILABLE", "Contact service unavailable");
    }

    reply.header("Cache-Control", "no-store");

    // Enforce bounded per-IP rate limiting BEFORE validation/DB writes.
    const decision = contactRateLimiter.consume(request.ip);
    if (!decision.allowed) {
      reply.header("Retry-After", String(decision.retryAfterSeconds));
      return reply.code(429).send({
        error: "Too many contact submissions. Please try again later.",
      });
    }

    // Check hidden honeypot silently even if other fields are junk so bots get no oracle.
    const rawBody = request.body as Record<string, unknown> | null | undefined;
    if (
      rawBody &&
      typeof rawBody === "object" &&
      typeof rawBody.website === "string" &&
      rawBody.website.trim().length > 0
    ) {
      request.log.info(
        { event: "contact_honeypot_triggered" },
        "Dropped suspected spam contact submission via honeypot"
      );
      return reply.code(202).send({ status: "accepted" });
    }

    const parsed = contactSubmitBodySchema.safeParse(request.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return reply.code(400).send({
        error: firstIssue
          ? `${firstIssue.path.join(".") || "body"}: ${firstIssue.message}`
          : "Invalid contact submission",
      });
    }

    const created = await createContactMessage(app.db, {
      senderName: parsed.data.senderName,
      senderEmail: parsed.data.senderEmail,
      subject: parsed.data.subject,
      body: parsed.data.body,
    });

    return reply.code(201).send({
      status: "accepted",
      id: created.id,
    });
  });
};

export interface ContactAdminRoutesOptions {
  jwtConfig: JwtConfig;
}

/**
 * Protected Admin CMS Contact Message Inbox endpoints mounted under `/api/admin`.
 * Enforces `inbox:read` (all roles), `inbox:write` (`OWNER`/`ADMIN`/`EDITOR`),
 * and `inbox:delete` (`OWNER`/`ADMIN` only).
 */
export const contactAdminRoutes: FastifyPluginAsync<ContactAdminRoutesOptions> = async (
  app,
  options
) => {
  const requireAuth = createRequireAuth(options.jwtConfig);
  const canRead = [requireAuth, requirePermission("inbox:read")];
  const canWrite = [requireAuth, requirePermission("inbox:write")];
  const canDelete = [requireAuth, requirePermission("inbox:delete")];

  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("Cache-Control", "private, no-store");
    reply.header("Pragma", "no-cache");
    reply.header("X-Robots-Tag", "noindex, nofollow");
    return payload;
  });

  app.get("/messages", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CONTACT_UNAVAILABLE", "Contact service unavailable");
    const query = listMessagesQuerySchema.safeParse(request.query);
    if (!query.success) throw new CmsError(400, "INVALID_QUERY", "Invalid message status filter");
    const messages = await listContactMessages(app.db, { status: query.data.status });
    return reply.code(200).send({ messages });
  });

  app.get("/messages/:id", { preHandler: canRead }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CONTACT_UNAVAILABLE", "Contact service unavailable");
    const parsedId = uuidParamSchema.safeParse(request.params);
    if (!parsedId.success) throw new CmsError(400, "INVALID_ID", "Invalid message identifier");
    const message = await getContactMessageById(app.db, parsedId.data.id);
    if (!message) return reply.code(404).send({ error: "Contact message not found" });
    return reply.code(200).send({ message });
  });

  app.patch("/messages/:id", { preHandler: canWrite }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CONTACT_UNAVAILABLE", "Contact service unavailable");
    const parsedId = uuidParamSchema.safeParse(request.params);
    if (!parsedId.success) throw new CmsError(400, "INVALID_ID", "Invalid message identifier");
    const parsedBody = patchMessageStatusSchema.safeParse(request.body);
    if (!parsedBody.success) {
      throw new CmsError(400, "VALIDATION_ERROR", "Invalid message status");
    }
    const updated = await updateContactMessageStatus(
      app.db,
      parsedId.data.id,
      parsedBody.data.messageStatus
    );
    if (!updated) return reply.code(404).send({ error: "Contact message not found" });
    return reply.code(200).send({ message: updated });
  });

  app.delete("/messages/:id", { preHandler: canDelete }, async (request, reply) => {
    if (!app.db) throw new CmsError(503, "CONTACT_UNAVAILABLE", "Contact service unavailable");
    const parsedId = uuidParamSchema.safeParse(request.params);
    if (!parsedId.success) throw new CmsError(400, "INVALID_ID", "Invalid message identifier");
    const deleted = await deleteContactMessage(app.db, parsedId.data.id);
    if (!deleted) return reply.code(404).send({ error: "Contact message not found" });
    return reply.code(200).send({ status: "deleted" });
  });
};

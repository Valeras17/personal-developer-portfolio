import { count, desc, eq } from "drizzle-orm";
import type {
  AdminContactListQuery,
  ContactMessageDto,
  ContactSubmissionInput,
  PaginatedContactMessagesDto,
} from "@portfolio/shared";
import type { AppDatabase } from "../../db/client.js";
import { contactMessages } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";

export class ContactService {
  private readonly db: AppDatabase;

  constructor(db: AppDatabase) {
    this.db = db;
  }

  private toDto(row: typeof contactMessages.$inferSelect): ContactMessageDto {
    return {
      id: row.id,
      name: row.senderName,
      email: row.senderEmail,
      subject: row.subject,
      message: row.message,
      isRead: row.isRead,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /**
   * Stores a validated public visitor contact message.
   * Silently discards automated bot submissions that populate the honeypot field
   * without writing a database row.
   */
  public async submitPublicMessage(input: ContactSubmissionInput): Promise<{ stored: boolean }> {
    if (input.website && input.website.trim().length > 0) {
      return { stored: false };
    }

    await this.db.insert(contactMessages).values({
      senderName: input.name,
      senderEmail: input.email,
      subject: input.subject,
      message: input.message,
      isRead: false,
      readAt: null,
      createdAt: new Date(),
    });

    return { stored: true };
  }

  public async listAdminMessages(
    query: Partial<AdminContactListQuery> = {},
  ): Promise<PaginatedContactMessagesDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;
    const filterWhere =
      query.isRead !== undefined ? eq(contactMessages.isRead, query.isRead) : undefined;

    const rowsQuery = filterWhere
      ? this.db
          .select()
          .from(contactMessages)
          .where(filterWhere)
          .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
          .limit(limit)
          .offset(offset)
      : this.db
          .select()
          .from(contactMessages)
          .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
          .limit(limit)
          .offset(offset);

    const totalQuery = filterWhere
      ? this.db.select({ value: count() }).from(contactMessages).where(filterWhere)
      : this.db.select({ value: count() }).from(contactMessages);

    const unreadQuery = this.db
      .select({ value: count() })
      .from(contactMessages)
      .where(eq(contactMessages.isRead, false));

    const [rows, [totalRow], [unreadRow]] = await Promise.all([rowsQuery, totalQuery, unreadQuery]);

    const total = totalRow?.value ?? 0;
    const unreadCount = unreadRow?.value ?? 0;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      messages: rows.map((row) => this.toDto(row)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
      unreadCount,
    };
  }

  public async getAdminMessageById(id: string): Promise<ContactMessageDto> {
    const rows = await this.db
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.id, id))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Contact message not found.");
    }

    return this.toDto(row);
  }

  public async updateReadState(id: string, isRead: boolean): Promise<ContactMessageDto> {
    const [updated] = await this.db
      .update(contactMessages)
      .set({
        isRead,
        readAt: isRead ? new Date() : null,
      })
      .where(eq(contactMessages.id, id))
      .returning();

    if (!updated) {
      throw new AppError(404, "NOT_FOUND", "Contact message not found.");
    }

    return this.toDto(updated);
  }

  public async deleteMessage(id: string): Promise<{ id: string }> {
    const [deleted] = await this.db
      .delete(contactMessages)
      .where(eq(contactMessages.id, id))
      .returning({ id: contactMessages.id });

    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "Contact message not found.");
    }

    return deleted;
  }
}

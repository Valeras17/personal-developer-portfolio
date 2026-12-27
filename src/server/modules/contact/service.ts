import { desc, eq } from "drizzle-orm";
import type { AppDatabase } from "../../db/client.js";
import { contactMessages, type ContactMessage, type MessageStatus } from "../../db/schema.js";

export async function createContactMessage(
  db: AppDatabase,
  input: {
    senderName: string;
    senderEmail: string;
    subject?: string | null | undefined;
    body: string;
  }
): Promise<ContactMessage> {
  const [created] = await db
    .insert(contactMessages)
    .values({
      senderName: input.senderName,
      senderEmail: input.senderEmail.toLowerCase(),
      subject: input.subject ?? null,
      body: input.body,
      messageStatus: "new",
    })
    .returning();

  if (!created) {
    throw new Error("Failed to store contact message");
  }
  return created;
}

export async function listContactMessages(
  db: AppDatabase,
  filter?: { status?: MessageStatus | undefined }
): Promise<ContactMessage[]> {
  if (filter?.status) {
    return db
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.messageStatus, filter.status))
      .orderBy(desc(contactMessages.createdAt));
  }
  return db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt));
}

export async function getContactMessageById(
  db: AppDatabase,
  id: string
): Promise<ContactMessage | null> {
  const [row] = await db
    .select()
    .from(contactMessages)
    .where(eq(contactMessages.id, id))
    .limit(1);
  return row ?? null;
}

export async function updateContactMessageStatus(
  db: AppDatabase,
  id: string,
  messageStatus: MessageStatus
): Promise<ContactMessage | null> {
  const [updated] = await db
    .update(contactMessages)
    .set({
      messageStatus,
      updatedAt: new Date(),
    })
    .where(eq(contactMessages.id, id))
    .returning();
  return updated ?? null;
}

export async function deleteContactMessage(db: AppDatabase, id: string): Promise<boolean> {
  const [deleted] = await db
    .delete(contactMessages)
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });
  return Boolean(deleted);
}

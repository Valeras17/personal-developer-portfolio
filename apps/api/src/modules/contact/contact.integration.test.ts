import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { generate } from "otplib";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig, type ApiConfig } from "../../config/env.js";
import {
  contactMessages,
  createDb,
  type DatabaseHandle,
  ownerRecoveryCodes,
  ownerUsers,
  runMigrations,
  sessions,
} from "../../db/index.js";
import {
  bootstrapOwner,
  PasswordService,
  RecoveryCodesService,
  SecretCipherService,
  SessionService,
  TotpService,
} from "../auth/index.js";
import type { ContactService } from "./index.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

const TEST_TOTP_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_CSRF_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_OWNER_PASSWORD = "ContactApi!Owner#Password2026";

function extractCookie(headers: Record<string, unknown>, name: string): string {
  const raw = headers["set-cookie"];
  const list = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
  const found = list.find((item) => item.startsWith(`${name}=`));
  if (!found) return "";
  return (found.split(";")[0] ?? "").slice(name.length + 1);
}

describeDb("Contact API: Public Submission & Admin Inbox (Supertest + PostgreSQL 18)", () => {
  let handle: DatabaseHandle;
  let config: ApiConfig;
  let passwordService: PasswordService;
  let totpService: TotpService;
  let recoveryCodesService: RecoveryCodesService;
  let sessionService: SessionService;

  beforeAll(async () => {
    handle = createDb(testDatabaseUrl!);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await handle.db.execute(sql`CREATE SCHEMA public`);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await runMigrations(handle.db);

    config = loadConfig({
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      TOTP_ENCRYPTION_KEY: TEST_TOTP_KEY_HEX,
      SESSION_SECRET: TEST_SESSION_SECRET,
      CSRF_SECRET: TEST_CSRF_SECRET,
      PUBLIC_SITE_URL: "https://portfolio.example.dev",
      RATE_LIMIT_LOGIN_MAX: "100",
      RATE_LIMIT_2FA_MAX: "100",
      RATE_LIMIT_AUTH_SESSION_MAX: "200",
      RATE_LIMIT_CONTACT_MAX: "50",
    });

    passwordService = new PasswordService();
    totpService = new TotpService(new SecretCipherService(TEST_TOTP_KEY_HEX));
    recoveryCodesService = new RecoveryCodesService(TEST_TOTP_KEY_HEX);
    sessionService = new SessionService(handle.db, {
      sessionSecret: TEST_SESSION_SECRET,
      ttlHours: 24,
    });
  });

  beforeEach(async () => {
    await handle.db.delete(contactMessages);
    await handle.db.delete(sessions);
    await handle.db.delete(ownerRecoveryCodes);
    await handle.db.delete(ownerUsers);
  });

  afterAll(async () => {
    if (handle) {
      await handle.close();
    }
  });

  function makeApp(
    overrides: Partial<NodeJS.ProcessEnv> = {},
    customContactService?: ContactService,
  ) {
    const appConfig =
      Object.keys(overrides).length > 0
        ? loadConfig({
            NODE_ENV: "test",
            DATABASE_URL: testDatabaseUrl,
            TOTP_ENCRYPTION_KEY: TEST_TOTP_KEY_HEX,
            SESSION_SECRET: TEST_SESSION_SECRET,
            CSRF_SECRET: TEST_CSRF_SECRET,
            PUBLIC_SITE_URL: "https://portfolio.example.dev",
            ...overrides,
          })
        : config;

    return createApp(appConfig, {
      db: handle.db,
      passwordService,
      totpService,
      recoveryCodesService,
      sessionService,
      ...(customContactService ? { contactService: customContactService } : {}),
    });
  }

  async function loginOwner(app: ReturnType<typeof makeApp>) {
    const owner = await bootstrapOwner(
      handle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: "contact_owner",
        email: "owner@portfolio.dev",
        password: TEST_OWNER_PASSWORD,
      },
    );

    const totpCode = await generate({ secret: owner.manualTotpSecret });
    const loginRes = await request(app).post("/api/auth/login").send({
      identifier: "owner@portfolio.dev",
      password: TEST_OWNER_PASSWORD,
      totpCode,
    });

    const sessionToken = extractCookie(loginRes.headers, "portfolio_session");
    const csrfRes = await request(app)
      .get("/api/auth/csrf")
      .set("Cookie", `portfolio_session=${sessionToken}`);

    return {
      cookie: `portfolio_session=${sessionToken}`,
      csrfToken: csrfRes.body.csrfToken as string,
    };
  }

  it("validates public contact submissions strictly, enforces honeypot, persists valid messages, and hides DB errors", async () => {
    const app = makeApp();

    // Empty body
    expect((await request(app).post("/api/contact").send({})).status).toBe(400);

    // Invalid email
    expect(
      (
        await request(app).post("/api/contact").send({
          name: "Jane Recruiter",
          email: "not-an-email",
          subject: "Interview",
          message: "Would love to schedule an engineering interview with you.",
        })
      ).status,
    ).toBe(400);

    // Missing required field
    expect(
      (
        await request(app).post("/api/contact").send({
          name: "Jane Recruiter",
          email: "jane@example.com",
          message: "Missing subject field here.",
        })
      ).status,
    ).toBe(400);

    // Excessively long fields
    expect(
      (
        await request(app)
          .post("/api/contact")
          .send({
            name: "A".repeat(130),
            email: "jane@example.com",
            subject: "Valid Subject",
            message: "Valid message body longer than ten characters.",
          })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post("/api/contact")
          .send({
            name: "Jane Recruiter",
            email: "jane@example.com",
            subject: "Valid Subject",
            message: "X".repeat(5005),
          })
      ).status,
    ).toBe(400);

    // Unexpected field rejected (.strict())
    expect(
      (
        await request(app).post("/api/contact").send({
          name: "Jane Recruiter",
          email: "jane@example.com",
          subject: "Valid Subject",
          message: "Valid message body longer than ten characters.",
          isRead: true,
        })
      ).status,
    ).toBe(400);

    // Invalid input types rejected
    expect(
      (
        await request(app)
          .post("/api/contact")
          .send({
            name: 12345,
            email: "jane@example.com",
            subject: ["array"],
            message: "Valid message body longer than ten characters.",
          })
      ).status,
    ).toBe(400);

    // Honeypot populated -> accepted silently without writing to PostgreSQL
    const botRes = await request(app).post("/api/contact").send({
      name: "Spam Bot",
      email: "bot@spam.example",
      subject: "Buy links",
      message: "Automated spam message with honeypot filled.",
      website: "https://spam.example",
    });
    expect(botRes.status).toBe(202);
    expect(await handle.db.select().from(contactMessages)).toHaveLength(0);

    // Valid submission succeeds and persists cleanly without exposing internal DB ID
    const validRes = await request(app).post("/api/contact").send({
      name: "  Alex Hiring Manager  ",
      email: "Alex@Company.com",
      subject: "  Full-Stack Role  ",
      message: "  Hello, we reviewed your portfolio and would like to talk.  ",
    });
    expect(validRes.status).toBe(201);
    expect(validRes.body).toEqual({
      ok: true,
      message: "Your message has been received.",
    });
    expect("id" in validRes.body).toBe(false);

    const rows = await handle.db.select().from(contactMessages);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.senderName).toBe("Alex Hiring Manager");
    expect(rows[0]!.senderEmail).toBe("alex@company.com");
    expect(rows[0]!.subject).toBe("Full-Stack Role");
    expect(rows[0]!.isRead).toBe(false);
    expect(rows[0]!.readAt).toBeNull();

    // Database error never leaks SQL details or stack traces
    const brokenService = {
      submitPublicMessage: async () => {
        throw new Error('PG ERROR: relation "contact_messages" password=secret');
      },
    } as unknown as ContactService;
    const brokenApp = makeApp({}, brokenService);
    const dbErrRes = await request(brokenApp).post("/api/contact").send({
      name: "Alex",
      email: "alex@company.com",
      subject: "Test",
      message: "Valid message body longer than ten characters.",
    });
    expect(dbErrRes.status).toBe(500);
    expect(dbErrRes.body).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred.",
      },
    });
    expect(JSON.stringify(dbErrRes.body)).not.toContain("contact_messages");
    expect(JSON.stringify(dbErrRes.body)).not.toContain("secret");
  });

  it("enforces public contact rate limiting with HTTP 429 and does not create DB rows for blocked requests", async () => {
    const strictApp = makeApp({
      RATE_LIMIT_CONTACT_WINDOW_MS: "60000",
      RATE_LIMIT_CONTACT_MAX: "2",
    });

    const payload = {
      name: "Visitor",
      email: "visitor@example.com",
      subject: "Hello",
      message: "Testing public contact endpoint rate limiting behavior.",
    };

    expect((await request(strictApp).post("/api/contact").send(payload)).status).toBe(201);
    expect((await request(strictApp).post("/api/contact").send(payload)).status).toBe(201);

    const third = await request(strictApp).post("/api/contact").send(payload);
    expect(third.status).toBe(429);
    expect(third.headers["retry-after"]).toBeDefined();
    expect(third.body.error.code).toBe("RATE_LIMITED");

    expect(await handle.db.select().from(contactMessages)).toHaveLength(2);
  });

  it("protects admin inbox with Owner auth + CSRF and supports pagination, filtering, read/unread updates, and deletion", async () => {
    const app = makeApp();
    const auth = await loginOwner(app);

    // Seed 3 contact messages with distinct timestamps for deterministic newest-first ordering
    const base = Date.now() - 60_000;
    const [m1, m2, m3] = await handle.db
      .insert(contactMessages)
      .values([
        {
          senderName: "First Sender",
          senderEmail: "first@example.com",
          subject: "Oldest Inquiry",
          message: "Oldest contact inquiry body content.",
          isRead: false,
          createdAt: new Date(base),
        },
        {
          senderName: "Second Sender",
          senderEmail: "second@example.com",
          subject: "Middle Inquiry",
          message: "Middle contact inquiry body content.",
          isRead: true,
          readAt: new Date(base + 15_000),
          createdAt: new Date(base + 10_000),
        },
        {
          senderName: "Third Sender",
          senderEmail: "third@example.com",
          subject: "Newest Inquiry",
          message: "Newest contact inquiry body content.",
          isRead: false,
          createdAt: new Date(base + 20_000),
        },
      ])
      .returning();

    // Anonymous requests rejected
    expect((await request(app).get("/api/admin/contact")).status).toBe(401);
    expect((await request(app).get(`/api/admin/contact/${m1!.id}`)).status).toBe(401);
    expect(
      (await request(app).patch(`/api/admin/contact/${m1!.id}`).send({ isRead: true })).status,
    ).toBe(401);
    expect((await request(app).delete(`/api/admin/contact/${m1!.id}`)).status).toBe(401);

    // Authenticated mutations without CSRF rejected
    expect(
      (
        await request(app)
          .patch(`/api/admin/contact/${m1!.id}`)
          .set("Cookie", auth.cookie)
          .send({ isRead: true })
      ).status,
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/admin/contact/${m1!.id}`).set("Cookie", auth.cookie)).status,
    ).toBe(403);

    // Paginated listing (page 1, limit 2 -> m3, m2)
    const page1 = await request(app)
      .get("/api/admin/contact?page=1&limit=2")
      .set("Cookie", auth.cookie);
    expect(page1.status).toBe(200);
    expect(page1.body.messages.map((m: { id: string }) => m.id)).toEqual([m3!.id, m2!.id]);
    expect(page1.body.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(page1.body.unreadCount).toBe(2);

    // Page 2 -> m1
    const page2 = await request(app)
      .get("/api/admin/contact?page=2&limit=2")
      .set("Cookie", auth.cookie);
    expect(page2.status).toBe(200);
    expect(page2.body.messages.map((m: { id: string }) => m.id)).toEqual([m1!.id]);

    // Filter unread & read
    const unreadOnly = await request(app)
      .get("/api/admin/contact?isRead=false")
      .set("Cookie", auth.cookie);
    expect(unreadOnly.status).toBe(200);
    expect(unreadOnly.body.messages.map((m: { id: string }) => m.id)).toEqual([m3!.id, m1!.id]);
    expect(unreadOnly.body.pagination.total).toBe(2);

    const readOnly = await request(app)
      .get("/api/admin/contact?isRead=true")
      .set("Cookie", auth.cookie);
    expect(readOnly.status).toBe(200);
    expect(readOnly.body.messages.map((m: { id: string }) => m.id)).toEqual([m2!.id]);
    expect(readOnly.body.unreadCount).toBe(2);

    // Bounded pagination rejects excessive limit
    expect(
      (await request(app).get("/api/admin/contact?limit=100").set("Cookie", auth.cookie)).status,
    ).toBe(400);

    // Retrieve individual message & 404 on missing ID
    const detail = await request(app)
      .get(`/api/admin/contact/${m3!.id}`)
      .set("Cookie", auth.cookie);
    expect(detail.status).toBe(200);
    expect(detail.body.message.subject).toBe("Newest Inquiry");

    expect(
      (
        await request(app)
          .get(`/api/admin/contact/${crypto.randomUUID()}`)
          .set("Cookie", auth.cookie)
      ).status,
    ).toBe(404);
    expect(
      (await request(app).get("/api/admin/contact/not-a-uuid").set("Cookie", auth.cookie)).status,
    ).toBe(400);

    // Mark read -> sets readAt; mark unread -> clears readAt; reject invalid update
    const badPatch = await request(app)
      .patch(`/api/admin/contact/${m3!.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ isRead: "yes" });
    expect(badPatch.status).toBe(400);

    const markRead = await request(app)
      .patch(`/api/admin/contact/${m3!.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ isRead: true });
    expect(markRead.status).toBe(200);
    expect(markRead.body.message.isRead).toBe(true);
    expect(markRead.body.message.readAt).not.toBeNull();

    const markUnread = await request(app)
      .patch(`/api/admin/contact/${m3!.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken)
      .send({ isRead: false });
    expect(markUnread.status).toBe(200);
    expect(markUnread.body.message.isRead).toBe(false);
    expect(markUnread.body.message.readAt).toBeNull();

    // Missing ID update returns 404
    expect(
      (
        await request(app)
          .patch(`/api/admin/contact/${crypto.randomUUID()}`)
          .set("Cookie", auth.cookie)
          .set("X-CSRF-Token", auth.csrfToken)
          .send({ isRead: true })
      ).status,
    ).toBe(404);

    // Delete message -> 200; subsequent GET and DELETE return 404
    const delRes = await request(app)
      .delete(`/api/admin/contact/${m2!.id}`)
      .set("Cookie", auth.cookie)
      .set("X-CSRF-Token", auth.csrfToken);
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ ok: true, id: m2!.id });

    expect(
      (await request(app).get(`/api/admin/contact/${m2!.id}`).set("Cookie", auth.cookie)).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/admin/contact/${m2!.id}`)
          .set("Cookie", auth.cookie)
          .set("X-CSRF-Token", auth.csrfToken)
      ).status,
    ).toBe(404);
  });
});

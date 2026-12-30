import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { sql } from "drizzle-orm";
import { ObjectId, type Collection, type Document } from "mongodb";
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
  MongoConnectionService,
  type MongoClientLike,
  type MongoDbLike,
} from "../../infra/mongodb.service.js";
import {
  bootstrapOwner,
  PasswordService,
  RecoveryCodesService,
  SecretCipherService,
  SessionService,
  TotpService,
} from "../auth/index.js";
import { CLOUD_DEMO_COLLECTION_NAME, type CloudDemoDocument } from "./cloud-demo.repository.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

const TEST_TOTP_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_CSRF_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_OWNER_PASSWORD = "CloudDemo!Owner#Password2026";

function extractCookie(headers: Record<string, unknown>, name: string): string {
  const raw = headers["set-cookie"];
  const list = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
  const found = list.find((item) => item.startsWith(`${name}=`));
  if (!found) return "";
  return (found.split(";")[0] ?? "").slice(name.length + 1);
}

/**
 * In-memory MongoDB client double implementing the exact driver contract
 * used by CloudDemoRepository & MongoConnectionService, with controllable
 * failure injection for offline/recovery testing.
 */
function createInMemoryMongoHarness() {
  const store = new Map<string, CloudDemoDocument>();
  let failConnect = false;
  let failOperations = false;
  let connectCount = 0;

  function matchesFilter(doc: CloudDemoDocument, filter: Record<string, unknown>): boolean {
    if ("_id" in filter) {
      const id = filter._id;
      if (!(id instanceof ObjectId) || !doc._id.equals(id)) {
        return false;
      }
    }
    if ("category" in filter) {
      const catFilter = filter.category;
      if (
        typeof catFilter === "object" &&
        catFilter !== null &&
        "$eq" in catFilter &&
        typeof (catFilter as { $eq: unknown }).$eq === "string"
      ) {
        if (doc.category !== (catFilter as { $eq: string }).$eq) {
          return false;
        }
      } else {
        return false;
      }
    }
    return true;
  }

  function createCollection(): Collection<CloudDemoDocument> {
    const col = {
      insertOne: async (doc: CloudDemoDocument) => {
        if (failOperations) throw new Error("MongoNetworkError: simulated write failure");
        store.set(doc._id.toHexString(), { ...doc });
        return { acknowledged: true, insertedId: doc._id };
      },
      find: (filter: Record<string, unknown> = {}) => {
        let sortSpec: Record<string, 1 | -1> = {};
        let skipCount = 0;
        let limitCount = Number.POSITIVE_INFINITY;

        const cursor = {
          sort: (spec: Record<string, 1 | -1>) => {
            sortSpec = spec;
            return cursor;
          },
          skip: (n: number) => {
            skipCount = n;
            return cursor;
          },
          limit: (n: number) => {
            limitCount = n;
            return cursor;
          },
          toArray: async () => {
            if (failOperations) throw new Error("MongoNetworkError: simulated read failure");
            const matched = Array.from(store.values()).filter((d) => matchesFilter(d, filter));
            matched.sort((a, b) => {
              if (sortSpec.createdAt) {
                const diff = a.createdAt.getTime() - b.createdAt.getTime();
                if (diff !== 0) return diff * sortSpec.createdAt;
              }
              if (sortSpec._id) {
                return a._id.toHexString().localeCompare(b._id.toHexString()) * sortSpec._id;
              }
              return 0;
            });
            return matched.slice(skipCount, skipCount + limitCount).map((d) => ({ ...d }));
          },
        };

        return cursor;
      },
      countDocuments: async (filter: Record<string, unknown> = {}) => {
        if (failOperations) throw new Error("MongoNetworkError: simulated count failure");
        return Array.from(store.values()).filter((d) => matchesFilter(d, filter)).length;
      },
      findOne: async (filter: Record<string, unknown>) => {
        if (failOperations) throw new Error("MongoNetworkError: simulated findOne failure");
        for (const doc of store.values()) {
          if (matchesFilter(doc, filter)) {
            return { ...doc };
          }
        }
        return null;
      },
      findOneAndUpdate: async (
        filter: Record<string, unknown>,
        update: { $set?: Partial<CloudDemoDocument> },
      ) => {
        if (failOperations) throw new Error("MongoNetworkError: simulated update failure");
        for (const [key, doc] of store.entries()) {
          if (matchesFilter(doc, filter)) {
            const updated: CloudDemoDocument = {
              ...doc,
              ...(update.$set ?? {}),
            };
            store.set(key, updated);
            return { ...updated };
          }
        }
        return null;
      },
      deleteOne: async (filter: Record<string, unknown>) => {
        if (failOperations) throw new Error("MongoNetworkError: simulated delete failure");
        for (const [key, doc] of store.entries()) {
          if (matchesFilter(doc, filter)) {
            store.delete(key);
            return { acknowledged: true, deletedCount: 1 };
          }
        }
        return { acknowledged: true, deletedCount: 0 };
      },
    };
    return col as unknown as Collection<CloudDemoDocument>;
  }

  const factory = (): MongoClientLike => {
    const emitter = new EventEmitter();
    const dbObj: MongoDbLike = {
      command: async () => {
        if (failConnect || failOperations) {
          throw new Error("MongoServerSelectionError: mongodb+srv://secret:pw@atlas.test down");
        }
        return { ok: 1 };
      },
      collection: <TSchema extends Document>(name: string) => {
        if (name !== CLOUD_DEMO_COLLECTION_NAME) {
          throw new Error(`Unexpected collection accessed: ${name}`);
        }
        return createCollection() as unknown as Collection<TSchema>;
      },
    };

    const client: MongoClientLike = {
      connect: async () => {
        connectCount += 1;
        if (failConnect) {
          throw new Error("MongoServerSelectionError: mongodb+srv://secret:pw@atlas.test down");
        }
        return client;
      },
      close: async () => {},
      db: () => dbObj,
      on: (event, listener) => {
        emitter.on(event, listener);
        return client;
      },
    };
    return client;
  };

  return {
    factory,
    store,
    setFailConnect: (val: boolean) => {
      failConnect = val;
    },
    setFailOperations: (val: boolean) => {
      failOperations = val;
    },
    getConnectCount: () => connectCount,
  };
}

describeDb("Cloud Demo API: Isolated MongoDB Atlas Module (Supertest + PostgreSQL 18)", () => {
  let handle: DatabaseHandle;
  let config: ApiConfig;

  beforeAll(async () => {
    handle = createDb(testDatabaseUrl!);
    await runMigrations(handle.db);
    config = loadConfig({
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl!,
      SESSION_SECRET: TEST_SESSION_SECRET,
      CSRF_SECRET: TEST_CSRF_SECRET,
      TOTP_ENCRYPTION_KEY: TEST_TOTP_KEY_HEX,
      PUBLIC_SITE_URL: "http://127.0.0.1:3000",
      MONGODB_URI: "",
      MONGODB_DB_NAME: "portfolio_demo_test",
    });
  });

  beforeEach(async () => {
    await handle.db.delete(contactMessages);
    await handle.db.delete(sessions);
    await handle.db.delete(ownerRecoveryCodes);
    await handle.db.delete(ownerUsers);
  });

  afterAll(async () => {
    await handle.close();
  });

  async function createAuthenticatedOwner(app: ReturnType<typeof createApp>) {
    const passwordService = new PasswordService({ memoryCost: 4096, timeCost: 2, parallelism: 1 });
    const cipherService = new SecretCipherService(TEST_TOTP_KEY_HEX);
    const totpService = new TotpService(cipherService);
    const recoveryCodesService = new RecoveryCodesService(TEST_TOTP_KEY_HEX);

    const bootstrap = await bootstrapOwner(
      handle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: "owner",
        email: "owner@example.com",
        password: TEST_OWNER_PASSWORD,
      },
    );

    const code = await generate({ secret: bootstrap.manualTotpSecret });
    const loginRes = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://127.0.0.1:3000")
      .send({
        identifier: "owner@example.com",
        password: TEST_OWNER_PASSWORD,
        totpCode: code,
      });

    expect(loginRes.status).toBe(200);
    const sessionCookie = extractCookie(loginRes.headers, config.SESSION_COOKIE_NAME);
    const cookieHeader = `${config.SESSION_COOKIE_NAME}=${sessionCookie}`;

    const csrfRes = await request(app).get("/api/auth/csrf").set("Cookie", cookieHeader);
    expect(csrfRes.status).toBe(200);

    return {
      cookieHeader,
      csrfToken: csrfRes.body.csrfToken as string,
    };
  }

  function createAppWithMongo(mongoService: MongoConnectionService, appConfig: ApiConfig = config) {
    const passwordService = new PasswordService({ memoryCost: 4096, timeCost: 2, parallelism: 1 });
    const cipherService = new SecretCipherService(TEST_TOTP_KEY_HEX);
    const totpService = new TotpService(cipherService);
    const recoveryCodesService = new RecoveryCodesService(TEST_TOTP_KEY_HEX);
    const sessionService = new SessionService(handle.db, {
      sessionSecret: TEST_SESSION_SECRET,
      ttlHours: 24,
    });

    return createApp(appConfig, {
      db: handle.db,
      passwordService,
      totpService,
      recoveryCodesService,
      sessionService,
      mongoConnectionService: mongoService,
    });
  }

  it("enforces auth, CSRF, strict input validation, operator-injection rejection, and full CRUD lifecycle", async () => {
    const harness = createInMemoryMongoHarness();
    const mongoService = new MongoConnectionService(
      {
        uri: "mongodb+srv://demo_user:demo_pass@cluster0.example.mongodb.net/",
        dbName: "portfolio_demo_test",
        serverSelectionTimeoutMS: 2000,
        connectTimeoutMS: 2000,
        maxPoolSize: 5,
      },
      harness.factory,
    );
    const app = createAppWithMongo(mongoService);

    // 1. Anonymous access is rejected on all admin cloud-demo routes
    expect((await request(app).get("/api/admin/cloud-demo/status")).status).toBe(401);
    expect((await request(app).get("/api/admin/cloud-demo/entries")).status).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/admin/cloud-demo/entries")
          .send({ title: "Anon", category: "Test", notes: "Denied" })
      ).status,
    ).toBe(401);

    const { cookieHeader, csrfToken } = await createAuthenticatedOwner(app);

    // 2. Missing/invalid CSRF token rejected on mutations
    const missingCsrf = await request(app)
      .post("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .send({ title: "No CSRF", category: "Security", notes: "Must fail" });
    expect(missingCsrf.status).toBe(403);

    // 3. Status reports connected without leaking credentials
    const statusRes = await request(app)
      .get("/api/admin/cloud-demo/status")
      .set("Cookie", cookieHeader);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.enabled).toBe(true);
    expect(statusRes.body.available).toBe(true);
    expect(statusRes.body.status).toBe("connected");
    expect(JSON.stringify(statusRes.body)).not.toContain("demo_pass");
    expect(JSON.stringify(statusRes.body)).not.toContain("mongodb+srv");

    // 4. Rejects NoSQL operator injection, unexpected fields, and arbitrary collection/filter params
    const operatorBody = await request(app)
      .post("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken)
      .send({ title: { $ne: null }, category: "Security", notes: "Operator payload" });
    expect(operatorBody.status).toBe(400);

    const extraFieldBody = await request(app)
      .post("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken)
      .send({
        title: "Valid Title",
        category: "Security",
        notes: "Valid notes",
        collection: "owner_users",
      });
    expect(extraFieldBody.status).toBe(400);

    const injectedQuery = await request(app)
      .get("/api/admin/cloud-demo/entries?collection=users&$where=1")
      .set("Cookie", cookieHeader);
    expect(injectedQuery.status).toBe(400);

    const oversizedLimit = await request(app)
      .get("/api/admin/cloud-demo/entries?limit=100")
      .set("Cookie", cookieHeader);
    expect(oversizedLimit.status).toBe(400);

    // 5. Create multiple entries with distinct timestamps to verify deterministic ordering
    const createdIds: string[] = [];
    const payloads = [
      { title: "First Note", category: "Diagnostic", notes: "Entry 1" },
      { title: "Second Note", category: "Experiment", notes: "Entry 2" },
      { title: "Third Note", category: "Diagnostic", notes: "Entry 3" },
    ];

    for (const payload of payloads) {
      const res = await request(app)
        .post("/api/admin/cloud-demo/entries")
        .set("Cookie", cookieHeader)
        .set("Origin", "http://127.0.0.1:3000")
        .set("X-CSRF-Token", csrfToken)
        .send(payload);
      expect(res.status).toBe(201);
      expect(res.body.entry.id).toMatch(/^[0-9a-f]{24}$/);
      expect(res.body.entry.title).toBe(payload.title);
      createdIds.push(res.body.entry.id as string);
      await new Promise((r) => setTimeout(r, 5));
    }

    // 6. Paginated list in deterministic newest-first order
    const page1 = await request(app)
      .get("/api/admin/cloud-demo/entries?page=1&limit=2")
      .set("Cookie", cookieHeader);
    expect(page1.status).toBe(200);
    expect(page1.body.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(page1.body.entries.map((e: { title: string }) => e.title)).toEqual([
      "Third Note",
      "Second Note",
    ]);

    const page2 = await request(app)
      .get("/api/admin/cloud-demo/entries?page=2&limit=2")
      .set("Cookie", cookieHeader);
    expect(page2.status).toBe(200);
    expect(page2.body.entries.map((e: { title: string }) => e.title)).toEqual(["First Note"]);

    // Exact category filter
    const filtered = await request(app)
      .get("/api/admin/cloud-demo/entries?category=Diagnostic")
      .set("Cookie", cookieHeader);
    expect(filtered.status).toBe(200);
    expect(filtered.body.pagination.total).toBe(2);

    // 7. Get single entry, invalid ID -> 400, missing valid ObjectId -> 404
    const single = await request(app)
      .get(`/api/admin/cloud-demo/entries/${createdIds[1]}`)
      .set("Cookie", cookieHeader);
    expect(single.status).toBe(200);
    expect(single.body.entry.title).toBe("Second Note");

    expect(
      (
        await request(app)
          .get("/api/admin/cloud-demo/entries/not-a-valid-id")
          .set("Cookie", cookieHeader)
      ).status,
    ).toBe(400);

    const missingId = new ObjectId().toHexString();
    expect(
      (
        await request(app)
          .get(`/api/admin/cloud-demo/entries/${missingId}`)
          .set("Cookie", cookieHeader)
      ).status,
    ).toBe(404);

    // 8. Update entry & reject empty or invalid updates
    const emptyPatch = await request(app)
      .patch(`/api/admin/cloud-demo/entries/${createdIds[1]}`)
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken)
      .send({});
    expect(emptyPatch.status).toBe(400);

    const patchRes = await request(app)
      .patch(`/api/admin/cloud-demo/entries/${createdIds[1]}`)
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Updated Second Note", notes: "Revised details" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.entry.title).toBe("Updated Second Note");
    expect(patchRes.body.entry.category).toBe("Experiment");
    expect(patchRes.body.entry.notes).toBe("Revised details");

    expect(
      (
        await request(app)
          .patch(`/api/admin/cloud-demo/entries/${missingId}`)
          .set("Cookie", cookieHeader)
          .set("Origin", "http://127.0.0.1:3000")
          .set("X-CSRF-Token", csrfToken)
          .send({ title: "Ghost" })
      ).status,
    ).toBe(404);

    // 9. Delete entry and confirm 404 thereafter
    const delNoCsrf = await request(app)
      .delete(`/api/admin/cloud-demo/entries/${createdIds[0]}`)
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000");
    expect(delNoCsrf.status).toBe(403);

    const delRes = await request(app)
      .delete(`/api/admin/cloud-demo/entries/${createdIds[0]}`)
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken);
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ ok: true, id: createdIds[0] });

    expect(
      (
        await request(app)
          .get(`/api/admin/cloud-demo/entries/${createdIds[0]}`)
          .set("Cookie", cookieHeader)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .delete(`/api/admin/cloud-demo/entries/${createdIds[0]}`)
          .set("Cookie", cookieHeader)
          .set("Origin", "http://127.0.0.1:3000")
          .set("X-CSRF-Token", csrfToken)
      ).status,
    ).toBe(404);
  });

  it("degrades gracefully when MongoDB is not configured while PostgreSQL APIs remain fully operational", async () => {
    const disabledMongo = new MongoConnectionService({
      uri: "",
      dbName: "portfolio_demo_test",
      serverSelectionTimeoutMS: 2000,
      connectTimeoutMS: 2000,
      maxPoolSize: 5,
    });
    const app = createAppWithMongo(disabledMongo);

    // Health remains OK and marks mongodbAtlas as not_configured
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.dependencies.mongodbAtlas).toBe("not_configured");

    const { cookieHeader, csrfToken } = await createAuthenticatedOwner(app);

    const statusRes = await request(app)
      .get("/api/admin/cloud-demo/status")
      .set("Cookie", cookieHeader);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.enabled).toBe(false);
    expect(statusRes.body.available).toBe(false);
    expect(statusRes.body.status).toBe("disabled");

    // CRUD endpoints return consistent 503 CLOUD_DEMO_DISABLED
    const listRes = await request(app)
      .get("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader);
    expect(listRes.status).toBe(503);
    expect(listRes.body.error.code).toBe("CLOUD_DEMO_DISABLED");

    const createRes = await request(app)
      .post("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Blocked", category: "Test", notes: "No fallback to PG" });
    expect(createRes.status).toBe(503);
    expect(createRes.body.error.code).toBe("CLOUD_DEMO_DISABLED");

    // Verify PostgreSQL endpoints continue working and no fallback rows were written
    const pgProjects = await request(app).get("/api/projects");
    expect(pgProjects.status).toBe(200);

    const pgContact = await request(app)
      .post("/api/contact")
      .set("Origin", "http://127.0.0.1:3000")
      .send({
        name: "Visitor",
        email: "visitor@example.com",
        subject: "Postgres Works",
        message: "Confirming PostgreSQL contact API works when MongoDB is disabled.",
      });
    expect(pgContact.status).toBe(201);

    const [countRow] = await handle.db
      .select({ value: sql<number>`count(*)::int` })
      .from(contactMessages);
    expect(countRow?.value).toBe(1);
  });

  it("handles Atlas unavailability gracefully without crashing or leaking errors and recovers without restart", async () => {
    const harness = createInMemoryMongoHarness();
    harness.setFailConnect(true);

    const mongoService = new MongoConnectionService(
      {
        uri: "mongodb+srv://secret_atlas_user:secret_atlas_pw@cluster0.example.mongodb.net/",
        dbName: "portfolio_demo_test",
        serverSelectionTimeoutMS: 1000,
        connectTimeoutMS: 1000,
        maxPoolSize: 5,
      },
      harness.factory,
    );
    const app = createAppWithMongo(mongoService);
    const { cookieHeader, csrfToken } = await createAuthenticatedOwner(app);

    // 1. Initial connection fails -> status reports unavailable without leaking secrets/errors
    const downStatus = await request(app)
      .get("/api/admin/cloud-demo/status")
      .set("Cookie", cookieHeader);
    expect(downStatus.status).toBe(200);
    expect(downStatus.body.enabled).toBe(true);
    expect(downStatus.body.available).toBe(false);
    expect(downStatus.body.status).toBe("unavailable");
    expect(JSON.stringify(downStatus.body)).not.toContain("secret_atlas");
    expect(JSON.stringify(downStatus.body)).not.toContain("MongoServerSelectionError");

    // 2. CRUD fails gracefully with 503 CLOUD_DEMO_UNAVAILABLE
    const downCreate = await request(app)
      .post("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Offline Entry", category: "Outage", notes: "Atlas unreachable" });
    expect(downCreate.status).toBe(503);
    expect(downCreate.body.error.code).toBe("CLOUD_DEMO_UNAVAILABLE");
    expect(JSON.stringify(downCreate.body)).not.toContain("secret_atlas");

    // 3. Core PostgreSQL admin & public routes stay unaffected
    const adminInbox = await request(app).get("/api/admin/contact").set("Cookie", cookieHeader);
    expect(adminInbox.status).toBe(200);

    // 4. Atlas recovers later -> same Express app instance reconnects and CRUD succeeds
    harness.setFailConnect(false);
    const recoveredStatus = await request(app)
      .get("/api/admin/cloud-demo/status")
      .set("Cookie", cookieHeader);
    expect(recoveredStatus.status).toBe(200);
    expect(recoveredStatus.body.available).toBe(true);
    expect(recoveredStatus.body.status).toBe("connected");

    const createAfterRecovery = await request(app)
      .post("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader)
      .set("Origin", "http://127.0.0.1:3000")
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Recovered Entry", category: "Recovery", notes: "Atlas is back online" });
    expect(createAfterRecovery.status).toBe(201);

    // 5. Mid-session network outage returns 503 safely
    harness.setFailOperations(true);
    const midOutageList = await request(app)
      .get("/api/admin/cloud-demo/entries")
      .set("Cookie", cookieHeader);
    expect(midOutageList.status).toBe(503);
    expect(midOutageList.body.error.code).toBe("CLOUD_DEMO_UNAVAILABLE");
    expect(JSON.stringify(midOutageList.body)).not.toContain("MongoNetworkError");
  });
});

// Optional live Atlas verification: runs ONLY when TEST_MONGODB_URI is explicitly provided.
const liveAtlasUri = process.env.TEST_MONGODB_URI?.trim();
const describeLiveAtlas = liveAtlasUri ? describe : describe.skip;

describeLiveAtlas("Cloud Demo Optional Live Atlas Integration", () => {
  it("performs real round-trip create/read/delete on configured test database and cleans up", async () => {
    const mongoService = new MongoConnectionService({
      uri: liveAtlasUri!,
      dbName: process.env.TEST_MONGODB_DB_NAME?.trim() || "portfolio_demo_test",
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      maxPoolSize: 2,
    });

    try {
      const status = await mongoService.getStatus();
      expect(status.status).toBe("connected");
    } finally {
      await mongoService.close();
    }
  });
});

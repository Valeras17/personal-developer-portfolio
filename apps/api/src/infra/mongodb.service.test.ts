import { EventEmitter } from "node:events";
import type { Collection, Document } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import {
  MongoConnectionService,
  type MongoClientLike,
  type MongoDbLike,
} from "./mongodb.service.js";
import { AppError } from "../middleware/error-handler.js";

function createFakeMongoClient(
  options: {
    connectImpl?: () => Promise<void>;
    pingImpl?: () => Promise<Document>;
  } = {},
) {
  const emitter = new EventEmitter();
  const connect = vi.fn(async () => {
    if (options.connectImpl) {
      await options.connectImpl();
    }
    return client;
  });
  const close = vi.fn(async () => {});
  const command = vi.fn(async () => {
    if (options.pingImpl) {
      return options.pingImpl();
    }
    return { ok: 1 };
  });

  const dbObj: MongoDbLike = {
    command,
    collection: <TSchema extends Document>() => ({}) as Collection<TSchema>,
  };

  const client: MongoClientLike & { emitEvent: (event: string) => void } = {
    connect,
    close,
    db: vi.fn(() => dbObj),
    on: (event, listener) => {
      emitter.on(event, listener);
      return client;
    },
    emitEvent: (event: string) => {
      emitter.emit(event);
    },
  };

  return { client, connect, close, command };
}

describe("MongoConnectionService", () => {
  it("reports disabled and never creates a client when MONGODB_URI is absent", async () => {
    const factory = vi.fn();
    const service = new MongoConnectionService(
      {
        uri: "   ",
        dbName: "portfolio_demo",
        serverSelectionTimeoutMS: 2000,
        connectTimeoutMS: 2000,
        maxPoolSize: 5,
      },
      factory,
    );

    expect(service.isEnabled()).toBe(false);
    expect(service.getSnapshotState()).toBe("disabled");
    expect(service.getHealthDependencyStatus()).toBe("not_configured");

    const status = await service.getStatus();
    expect(status.enabled).toBe(false);
    expect(status.available).toBe(false);
    expect(status.status).toBe("disabled");
    expect(factory).not.toHaveBeenCalled();

    await expect(service.getDatabase()).rejects.toMatchObject({
      statusCode: 503,
      code: "CLOUD_DEMO_DISABLED",
    });
  });

  it("connects lazily with bounded timeouts, deduplicates concurrent initialization, and exposes connecting state", async () => {
    let resolveConnect!: () => void;
    const pendingConnect = new Promise<void>((resolve) => {
      resolveConnect = resolve;
    });

    const fake = createFakeMongoClient({ connectImpl: () => pendingConnect });
    const factory = vi.fn(() => fake.client);

    const service = new MongoConnectionService(
      {
        uri: "mongodb+srv://secret_user:secret_pass@cluster0.example.mongodb.net/?retryWrites=true",
        dbName: "portfolio_demo",
        serverSelectionTimeoutMS: 3500,
        connectTimeoutMS: 2500,
        maxPoolSize: 4,
      },
      factory,
    );

    const firstAttempt = service.connect();
    const secondAttempt = service.connect();

    // While connection is in flight, status reports "connecting" without creating a duplicate client.
    const midStatus = await service.getStatus();
    expect(midStatus.enabled).toBe(true);
    expect(midStatus.available).toBe(false);
    expect(midStatus.status).toBe("connecting");
    expect(midStatus.message).not.toContain("secret_user");
    expect(midStatus.message).not.toContain("secret_pass");
    expect(factory).toHaveBeenCalledTimes(1);

    resolveConnect();
    const [clientA, clientB] = await Promise.all([firstAttempt, secondAttempt]);
    expect(clientA).toBe(fake.client);
    expect(clientB).toBe(fake.client);
    expect(fake.connect).toHaveBeenCalledTimes(1);

    expect(factory).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        serverSelectionTimeoutMS: 3500,
        connectTimeoutMS: 2500,
        maxPoolSize: 4,
      }),
    );

    const connectedStatus = await service.getStatus();
    expect(connectedStatus.enabled).toBe(true);
    expect(connectedStatus.available).toBe(true);
    expect(connectedStatus.status).toBe("connected");
    expect(service.getHealthDependencyStatus()).toBe("connected");

    await service.close();
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("handles connection failure without leaking credentials and recovers when Atlas becomes reachable again", async () => {
    let shouldFail = true;
    const factory = vi.fn(
      () =>
        createFakeMongoClient({
          connectImpl: async () => {
            if (shouldFail) {
              throw new Error(
                "MongoServerSelectionError: mongodb+srv://leaked_user:leaked_pass@cluster.mongodb.net refused",
              );
            }
          },
        }).client,
    );

    const service = new MongoConnectionService(
      {
        uri: "mongodb+srv://leaked_user:leaked_pass@cluster.mongodb.net/",
        dbName: "portfolio_demo",
        serverSelectionTimeoutMS: 1000,
        connectTimeoutMS: 1000,
        maxPoolSize: 5,
      },
      factory,
    );

    const failedStatus = await service.getStatus();
    expect(failedStatus.enabled).toBe(true);
    expect(failedStatus.available).toBe(false);
    expect(failedStatus.status).toBe("unavailable");
    expect(failedStatus.message).not.toContain("leaked_user");
    expect(failedStatus.message).not.toContain("leaked_pass");
    expect(failedStatus.message).not.toContain("MongoServerSelectionError");

    try {
      await service.getDatabase();
      expect.unreachable("Expected getDatabase to throw AppError");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appErr = error as AppError;
      expect(appErr.statusCode).toBe(503);
      expect(appErr.code).toBe("CLOUD_DEMO_UNAVAILABLE");
      expect(appErr.message).not.toContain("leaked_pass");
    }

    // Atlas recovers later without restarting the app:
    shouldFail = false;
    const recoveredStatus = await service.getStatus();
    expect(recoveredStatus.available).toBe(true);
    expect(recoveredStatus.status).toBe("connected");
    expect(factory).toHaveBeenCalledTimes(3);
  });

  it("transitions to unavailable when heartbeat or operation fails after initial connection", async () => {
    let pingFails = false;
    const fake = createFakeMongoClient({
      pingImpl: async () => {
        if (pingFails) {
          throw new Error("socket timed out");
        }
        return { ok: 1 };
      },
    });
    const factory = vi.fn(() => fake.client);

    const service = new MongoConnectionService(
      {
        uri: "mongodb+srv://user:pass@cluster0.example.mongodb.net/",
        dbName: "portfolio_demo",
        serverSelectionTimeoutMS: 1000,
        connectTimeoutMS: 1000,
        maxPoolSize: 5,
      },
      factory,
    );

    await service.connect();
    expect(service.getSnapshotState()).toBe("connected");

    // Heartbeat failure updates snapshot immediately
    fake.client.emitEvent("serverHeartbeatFailed");
    expect(service.getSnapshotState()).toBe("unavailable");
    expect(service.getHealthDependencyStatus()).toBe("unavailable");

    // Heartbeat recovery restores snapshot
    fake.client.emitEvent("serverHeartbeatSucceeded");
    expect(service.getSnapshotState()).toBe("connected");

    // Runtime ping failure closes stale client and reports unavailable
    pingFails = true;
    const status = await service.getStatus();
    expect(status.status).toBe("unavailable");
    expect(status.available).toBe(false);
    expect(fake.close).toHaveBeenCalledTimes(1);

    // Operation failure after reconnect translates into safe 503 AppError
    pingFails = false;
    await expect(
      service.executeWithDatabase(async () => {
        throw new Error("connection reset by peer");
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: "CLOUD_DEMO_UNAVAILABLE",
    });
    expect(service.getSnapshotState()).toBe("unavailable");
  });
});

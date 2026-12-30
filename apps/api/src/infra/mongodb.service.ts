import {
  MongoClient,
  ServerApiVersion,
  type Collection,
  type Db,
  type Document,
  type MongoClientOptions,
} from "mongodb";
import type { CloudDemoStatusResponse, CloudDemoStatusValue } from "@portfolio/shared";
import { AppError } from "../middleware/error-handler.js";

export interface MongoConnectionConfig {
  uri: string;
  dbName: string;
  serverSelectionTimeoutMS: number;
  connectTimeoutMS: number;
  maxPoolSize: number;
}

export interface MongoDbLike {
  command(command: Document): Promise<Document>;
  collection<TSchema extends Document = Document>(name: string): Collection<TSchema>;
}

export interface MongoClientLike {
  connect(): Promise<this | MongoClient>;
  close(force?: boolean): Promise<void>;
  db(dbName?: string): MongoDbLike | Db;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
}

export type MongoClientFactory = (uri: string, options: MongoClientOptions) => MongoClientLike;

const defaultClientFactory: MongoClientFactory = (uri, options) => new MongoClient(uri, options);

const STATUS_MESSAGES: Record<CloudDemoStatusValue, string> = {
  disabled: "MongoDB Atlas cloud demo is not configured.",
  connecting: "Connecting to MongoDB Atlas.",
  connected: "MongoDB Atlas cloud demo is connected.",
  unavailable: "MongoDB Atlas is currently unavailable.",
};

function getSafeErrorName(error: unknown): string {
  if (error instanceof Error && error.name) {
    return error.name;
  }
  return "UnknownError";
}

export class MongoConnectionService {
  private readonly config: MongoConnectionConfig;
  private readonly clientFactory: MongoClientFactory;
  private client: MongoClientLike | null = null;
  private connectPromise: Promise<MongoClientLike> | null = null;
  private state: CloudDemoStatusValue;

  constructor(
    config: MongoConnectionConfig,
    clientFactory: MongoClientFactory = defaultClientFactory,
  ) {
    this.config = {
      ...config,
      uri: config.uri.trim(),
      dbName: config.dbName.trim() || "portfolio_demo",
    };
    this.clientFactory = clientFactory;
    this.state = this.config.uri.length > 0 ? "unavailable" : "disabled";
  }

  public isEnabled(): boolean {
    return this.config.uri.length > 0;
  }

  public getSnapshotState(): CloudDemoStatusValue {
    if (!this.isEnabled()) {
      return "disabled";
    }
    if (this.connectPromise !== null) {
      return "connecting";
    }
    return this.state;
  }

  public getHealthDependencyStatus(): "not_configured" | "connected" | "unavailable" {
    if (!this.isEnabled()) {
      return "not_configured";
    }
    return this.state === "connected" ? "connected" : "unavailable";
  }

  private buildStatus(status: CloudDemoStatusValue): CloudDemoStatusResponse {
    return {
      enabled: this.isEnabled(),
      available: status === "connected",
      status,
      message: STATUS_MESSAGES[status],
      checkedAt: new Date().toISOString(),
    };
  }

  private attachLifecycleListeners(candidate: MongoClientLike): void {
    if (typeof candidate.on !== "function") {
      return;
    }

    candidate.on("serverHeartbeatFailed", () => {
      if (this.client === candidate) {
        this.state = "unavailable";
      }
    });

    candidate.on("topologyClosed", () => {
      if (this.client === candidate) {
        this.client = null;
        this.state = this.isEnabled() ? "unavailable" : "disabled";
      }
    });

    candidate.on("serverHeartbeatSucceeded", () => {
      if (this.client === candidate) {
        this.state = "connected";
      }
    });
  }

  private async safeCloseClient(candidate: MongoClientLike | null): Promise<void> {
    if (!candidate) return;
    try {
      await candidate.close();
    } catch {
      // Ignore driver close errors during failure recovery or shutdown.
    }
  }

  public async connect(): Promise<MongoClientLike> {
    if (!this.isEnabled()) {
      throw new AppError(503, "CLOUD_DEMO_DISABLED", STATUS_MESSAGES.disabled);
    }

    if (this.client && this.state === "connected") {
      return this.client;
    }

    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.state = "connecting";

    const options: MongoClientOptions = {
      serverSelectionTimeoutMS: this.config.serverSelectionTimeoutMS,
      connectTimeoutMS: this.config.connectTimeoutMS,
      socketTimeoutMS: Math.max(this.config.connectTimeoutMS, 10_000),
      maxPoolSize: this.config.maxPoolSize,
      serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
      },
    };

    const existingStaleClient = this.client;
    this.client = null;

    const attempt = (async (): Promise<MongoClientLike> => {
      if (existingStaleClient) {
        await this.safeCloseClient(existingStaleClient);
      }

      let candidate: MongoClientLike | null = null;
      try {
        candidate = this.clientFactory(this.config.uri, options);
        await candidate.connect();
        await candidate.db(this.config.dbName).command({ ping: 1 });
        this.attachLifecycleListeners(candidate);
        this.client = candidate;
        this.state = "connected";
        return candidate;
      } catch (error) {
        await this.safeCloseClient(candidate);
        this.client = null;
        this.state = "unavailable";
        if (process.env.NODE_ENV !== "test") {
          console.warn(
            `[mongodb] connection unavailable (${getSafeErrorName(error)}); core PostgreSQL services remain active.`,
          );
        }
        throw new AppError(503, "CLOUD_DEMO_UNAVAILABLE", STATUS_MESSAGES.unavailable);
      } finally {
        this.connectPromise = null;
      }
    })();

    this.connectPromise = attempt;
    return attempt;
  }

  public async getDatabase(): Promise<MongoDbLike> {
    const activeClient = await this.connect();
    return activeClient.db(this.config.dbName);
  }

  public async getStatus(): Promise<CloudDemoStatusResponse> {
    if (!this.isEnabled()) {
      return this.buildStatus("disabled");
    }

    if (this.connectPromise) {
      return this.buildStatus("connecting");
    }

    if (this.client) {
      try {
        await this.client.db(this.config.dbName).command({ ping: 1 });
        this.state = "connected";
        return this.buildStatus("connected");
      } catch (error) {
        await this.markUnavailable(error);
        return this.buildStatus("unavailable");
      }
    }

    try {
      await this.connect();
      return this.buildStatus("connected");
    } catch {
      return this.buildStatus("unavailable");
    }
  }

  public async markUnavailable(error?: unknown): Promise<void> {
    if (!this.isEnabled()) {
      this.state = "disabled";
      return;
    }

    const failedClient = this.client;
    this.client = null;
    this.state = "unavailable";

    if (process.env.NODE_ENV !== "test" && error !== undefined) {
      console.warn(`[mongodb] operation unavailable (${getSafeErrorName(error)})`);
    }

    await this.safeCloseClient(failedClient);
  }

  public async executeWithDatabase<T>(operation: (db: MongoDbLike) => Promise<T>): Promise<T> {
    const db = await this.getDatabase();
    try {
      return await operation(db);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      await this.markUnavailable(error);
      throw new AppError(503, "CLOUD_DEMO_UNAVAILABLE", STATUS_MESSAGES.unavailable);
    }
  }

  public async close(): Promise<void> {
    const active = this.client;
    this.client = null;
    this.connectPromise = null;
    this.state = this.isEnabled() ? "unavailable" : "disabled";
    await this.safeCloseClient(active);
  }
}

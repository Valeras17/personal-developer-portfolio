import "dotenv/config";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { createDb, type DatabaseHandle } from "./db/client.js";
import { MongoConnectionService } from "./infra/mongodb.service.js";

const config = loadConfig();
const dbHandle: DatabaseHandle | undefined = config.DATABASE_URL
  ? createDb(config.DATABASE_URL)
  : undefined;

const mongoConnectionService = new MongoConnectionService({
  uri: config.MONGODB_URI,
  dbName: config.MONGODB_DB_NAME,
  serverSelectionTimeoutMS: config.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
  connectTimeoutMS: config.MONGODB_CONNECT_TIMEOUT_MS,
  maxPoolSize: config.MONGODB_MAX_POOL_SIZE,
});

const app = createApp(config, {
  ...(dbHandle ? { db: dbHandle.db } : {}),
  mongoConnectionService,
});

const server = app.listen(config.API_PORT, config.API_HOST, () => {
  console.log(
    `[portfolio-api] listening on http://${config.API_HOST}:${config.API_PORT} (${config.NODE_ENV})`,
  );
});

function shutdown(signal: string): void {
  console.log(`[portfolio-api] received ${signal}, closing HTTP server...`);
  server.close(async () => {
    try {
      await mongoConnectionService.close();
      if (dbHandle) {
        await dbHandle.close();
      }
    } finally {
      process.exit(0);
    }
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

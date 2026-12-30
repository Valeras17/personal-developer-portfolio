import "dotenv/config";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";

const config = loadConfig();
const app = createApp(config);

const server = app.listen(config.API_PORT, config.API_HOST, () => {
  console.log(
    `[portfolio-api] listening on http://${config.API_HOST}:${config.API_PORT} (${config.NODE_ENV})`,
  );
});

function shutdown(signal: string): void {
  console.log(`[portfolio-api] received ${signal}, closing HTTP server...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

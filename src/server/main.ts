import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";

/**
 * Production and local single-process server entrypoint.
 * Loads validated environment variables, boots Fastify + Astro SSR middleware,
 * and handles graceful shutdown so rotating logs flush cleanly.
 */
async function start(): Promise<void> {
  const env = loadEnv();
  const app = await buildApp({ env });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, "Shutting down server gracefully");
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, "Error during graceful shutdown");
      process.exit(1);
    }
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    await app.listen({ host: env.HOST, port: env.PORT });
    app.log.info(
      { host: env.HOST, port: env.PORT, nodeEnv: env.NODE_ENV },
      "Portfolio modular monolith listening"
    );
  } catch (err) {
    app.log.fatal({ err }, "Failed to start server");
    process.exit(1);
  }
}

void start();

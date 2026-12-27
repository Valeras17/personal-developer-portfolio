import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Integration suites share the local `personal_portfolio_test` PostgreSQL DB.
    fileParallelism: false,
  },
});

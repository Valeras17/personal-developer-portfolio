import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Run test files sequentially so PostgreSQL integration test files do not race on shared test DB resets.
    fileParallelism: false,
  },
});

import { defineConfig, passthroughImageService } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";

// Astro builds into dist/web/ using the official @astrojs/node middleware adapter
// so Fastify 5 hosts both the REST API and public SSR routes inside one Node.js process.
// passthroughImageService() eliminates the native `sharp` binary requirement on Termux ARM64.
// Inlining Astro's internal pure-JS runtime helpers keeps production `dependencies` minimal
// and ensures `dist/` runs cleanly under `npm ci --omit=dev` without `astro` installed at runtime.
export default defineConfig({
  srcDir: "./src/web",
  outDir: "./dist/web",
  output: "server",
  adapter: node({
    mode: "middleware",
  }),
  integrations: [react()],
  image: {
    service: passthroughImageService(),
  },
  vite: {
    ssr: {
      // Keep React/ReactDOM external (declared in production dependencies) while inlining
      // Astro's pure-JS internal helpers so `dist/` runs cleanly under `npm ci --omit=dev`.
      noExternal: /^(?!react(?:-dom)?(?:\/|$))/,
    },
  },
});

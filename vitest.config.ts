import { defineConfig } from "vitest/config";

// Separate from vite.config.ts on purpose: that config sets `root: "web"` for the
// Vite-built storefront/admin SPA, which would break resolution of server-side tests
// if reused here. The server is CommonJS/ts-node based (see tsconfig.server.json),
// but vitest transpiles TS itself (via esbuild) so no ts-node/tsconfig wiring is needed -
// it just needs to run in a Node environment instead of jsdom/browser.
export default defineConfig({
  test: {
    environment: "node",
    include: ["server/src/**/*.{test,spec}.ts"],
    restoreMocks: true,
  },
});

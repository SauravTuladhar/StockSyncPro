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
    // middleware/auth.ts and middleware/customerAuth.ts read JWT_SECRET into a
    // module-level const at import time, so it must be set before any test file's
    // static import runs - test.env applies before that, unlike setting it in a
    // beforeEach. Test-only value, unrelated to the real secret in .env.
    env: { JWT_SECRET: "test-secret-do-not-use-in-prod" },
  },
});

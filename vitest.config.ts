import { defineConfig } from "vitest/config";

// Separate from vite.config.ts, which loads the React Router plugin the tests do not need.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts", "test/**/*.test.mjs"],
    environment: "node",
    // The storefront tests run in jsdom (per file) on a store page: an origin gives them cookies and storage
    environmentOptions: { jsdom: { url: "https://shop.example/" } },
  },
});

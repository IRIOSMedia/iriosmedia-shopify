import { defineConfig } from "vitest/config";

// Separate from vite.config.ts, which loads the React Router plugin the tests do not need.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});

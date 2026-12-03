import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "edge-runtime",
    passWithNoTests: true,
    server: {
      deps: {
        inline: [
          "convex-test",
          "@sayedhfatimi/convex-email",
          "@convex-dev/rate-limiter",
          "@convex-dev/workpool",
        ],
      },
    },
    typecheck: { tsconfig: "./tsconfig.json" },
  },
});

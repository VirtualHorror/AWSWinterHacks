import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "apps/web/src"),
    },
  },
  test: {
    include: [
      "packages/core/test/**/*.test.ts",
      "policies/test/**/*.test.ts",
      "services/backend/test/**/*.test.ts",
      "infra/test/**/*.test.ts",
      "tools/test/**/*.test.ts",
      "apps/web/test/**/*.test.ts",
    ],
    environment: "node",
    reporters: ["default"],
    passWithNoTests: false,
  },
});

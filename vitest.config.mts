import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    globalSetup: ["./src/test/global-setup.ts"],
    include: ["src/**/*.test.ts", "evals/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: [
        "src/modules/**",
        "src/server/env.ts",
        "src/server/audit.ts",
        "src/server/rate-limit.ts",
        "src/server/auth/permissions.ts",
        "src/server/auth/api-keys.ts",
        "src/server/db/client.ts",
        "src/lib/**",
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    // Deterministic, non-secret values so credential encryption, email and the cron endpoint are testable.
    env: {
      BETTER_AUTH_SECRET: "test-only-secret-that-is-at-least-32-characters",
      RESEND_API_KEY: "re_test_key",
      EMAIL_FROM: "Digest <digest@example.test>",
      CRON_SECRET: "test-cron-secret-0123456789",
    },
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
        "src/server/alerts/**",
        "src/server/secret-box.ts",
        "src/server/share-links.ts",
        "src/server/safe-equal.ts",
        "src/lib/**",
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});

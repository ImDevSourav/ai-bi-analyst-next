import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3417);

/**
 * End-to-end tests drive the production build in a real browser against a real database.
 * Needs: DATABASE_URL (the restricted app role), BETTER_AUTH_SECRET, and a migrated database.
 * CI installs Chromium; locally, set E2E_BROWSER_CHANNEL=chrome to use an installed Google Chrome.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "pnpm start",
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      PORT: String(PORT),
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      LLM_API_KEY: "", // rule-based answers: deterministic and free
    },
  },
});

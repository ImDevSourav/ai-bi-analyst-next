import { randomBytes } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

/** Throwaway credentials for the app under test: unique per run, never reused anywhere else. */
const unique = randomBytes(4).toString("hex");
const USER = { name: `E2E ${unique}`, email: `e2e.${unique}@example.test`, password: `pw-${randomBytes(9).toString("base64url")}` };

async function signUp(page: Page, user: typeof USER) {
  await page.goto("/sign-up");
  await page.getByLabel(/name/i).fill(user.name);
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByLabel(/password/i).fill(user.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /no data yet/i })).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/dashboards");

  await expect(page).toHaveURL(/\/sign-in/);
});

test("a new user signs up, loads data, asks a question, pins a chart and shares it", async ({ page, browser }) => {
  await signUp(page, USER);

  // Sample data fills the dashboard, including the outlook charts.
  await page.getByRole("button", { name: "Load sample data" }).click();
  await expect(page.getByRole("heading", { name: /revenue (fell|rose)/i })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/What changed between/)).toBeVisible();
  await expect(page.getByText(/Revenue outlook/)).toBeVisible();

  // Ask for a chart; the answer cites tools and the chart can be pinned.
  await page.getByRole("link", { name: "Ask the analyst", exact: true }).click();
  await page.getByRole("button", { name: "Show monthly revenue as a chart" }).click();
  await expect(page.getByText(/monthly revenue chart/i)).toBeVisible({ timeout: 20_000 });
  await page.getByText("How I got this").click();
  await expect(page.getByText("generate_chart")).toBeVisible();

  await page.getByLabel("Name").fill("Monday review");
  await page.getByRole("button", { name: "Pin chart" }).click();
  await expect(page.getByRole("status").getByRole("link", { name: "Monday review" })).toBeVisible();

  // The dashboard shows the pinned chart and can export it.
  await page.goto("/dashboards");
  await page.getByRole("link", { name: /Monday review/ }).click();
  await expect(page.getByRole("heading", { name: "Monday review" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV" }).click();
  expect((await download).suggestedFilename()).toBe("monthly-revenue.csv");

  // Share it: the link works without signing in, and stops working once revoked.
  await page.getByRole("button", { name: "Create share link" }).click();
  const shareUrl = (await page.getByRole("status").locator("code").textContent()) ?? "";
  expect(shareUrl).toContain("/s/bish_");

  const visitor = await browser.newContext();
  const shared = await visitor.newPage();
  await shared.goto(shareUrl);
  await expect(shared.getByRole("heading", { name: "Monday review" })).toBeVisible();
  await expect(shared.getByText("Shared read-only view")).toBeVisible();
  await expect(shared.getByRole("button", { name: "Create share link" })).toHaveCount(0);

  await page.getByRole("button", { name: "Revoke" }).first().click();
  await expect(page.getByText(/Link .*… ·/)).toHaveCount(0);
  await shared.reload();
  await expect(shared.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await visitor.close();
});

test("another workspace cannot see that user's dashboards", async ({ browser }) => {
  const other = { name: `Other ${unique}`, email: `other.${unique}@example.test`, password: `pw-${randomBytes(9).toString("base64url")}` };
  const context = await browser.newContext();
  const page = await context.newPage();

  await signUp(page, other);
  await page.goto("/dashboards");

  await expect(page.getByText("Monday review")).toHaveCount(0);
  await context.close();
});

test("the public API reference and spec are reachable without signing in", async ({ page, request }) => {
  await page.goto("/docs");
  await expect(page.getByRole("heading", { name: "API reference" })).toBeVisible();

  const spec = await (await request.get("/api/openapi.json")).json();
  expect(spec.openapi).toBe("3.1.0");
});

test("the analyst's API refuses a missing key", async ({ request }) => {
  const response = await request.get("/api/v1/kpis");

  expect(response.status()).toBe(401);
});

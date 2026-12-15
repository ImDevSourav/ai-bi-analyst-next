import { describe, expect, test } from "vitest";

import { runWithWorkspace } from "@/server/db/client";
import { hashShareToken, createShareLink, listShareLinks, resolveShareLink, revokeShareLink, SHARE_LINK_DAYS } from "@/server/share-links";

import { describeWithDb } from "../../test/db";
import { OTHER_WORKSPACE_ID, TEST_WORKSPACE_ID } from "../../test/workspaces";
import { chartToCsv, csvFilename } from "./csv";
import {
  DashboardLimitError,
  addWidget,
  createDashboard,
  deleteDashboard,
  getDashboard,
  listDashboards,
  removeWidget,
} from "./store";
import { MAX_WIDGETS_PER_DASHBOARD, renderWidget, widgetDefinitionSchema } from "./widgets";

describe("chart CSV", () => {
  test("writes a header and one row per point", () => {
    const csv = chartToCsv({ yLabel: "Revenue", points: [{ label: "2026-01", value: 10.5 }, { label: "2026-02", value: 12 }] });

    expect(csv).toBe("label,Revenue\n2026-01,10.5\n2026-02,12\n");
  });

  test.each(["=HYPERLINK(\"x\")", "+1+1", "-2+3", "@SUM(A1)"])("neutralises the formula label %s", (label) => {
    const csv = chartToCsv({ yLabel: "Revenue", points: [{ label, value: 1 }] });

    expect(csv.split("\n")[1].replace(/^"/, "")).toMatch(/^'/);
  });

  test("quotes labels containing commas and quotes", () => {
    const csv = chartToCsv({ yLabel: "Revenue", points: [{ label: 'Home, "Kitchen"', value: 1 }] });

    expect(csv).toContain('"Home, ""Kitchen""",1');
  });

  test.each([["Monthly revenue", "monthly-revenue.csv"], ["!!!", "chart.csv"]])("names the file for %s", (title, name) => {
    expect(csvFilename(title)).toBe(name);
  });
});

describe("widget definitions", () => {
  test.each([
    [{ metric: "monthly_revenue", chartType: "line" }, true],
    [{ metric: "top_products", chartType: "bar", limit: 20 }, true],
    [{ metric: "top_products", chartType: "bar", limit: 21 }, false],
    [{ metric: "salary", chartType: "bar" }, false],
    [{ metric: "monthly_revenue", chartType: "radar" }, false],
  ])("%j is valid: %s", (input, valid) => {
    expect(widgetDefinitionSchema.safeParse(input).success).toBe(valid);
  });
});

const LINE = { metric: "monthly_revenue", chartType: "line", limit: 5 } as const;

describeWithDb("dashboards", () => {
  const created: { workspaceId: string; id: string }[] = [];
  const make = async (workspaceId: string, name: string) => {
    const id = await createDashboard(workspaceId, name, null);
    created.push({ workspaceId, id });
    return id;
  };

  test("creates a dashboard and pins charts to it in order", async () => {
    const id = await make(TEST_WORKSPACE_ID, "Weekly review");
    await addWidget(TEST_WORKSPACE_ID, id, LINE);
    await addWidget(TEST_WORKSPACE_ID, id, { metric: "top_products", chartType: "bar", limit: 3 });

    const view = await getDashboard(TEST_WORKSPACE_ID, id);

    expect(view?.name).toBe("Weekly review");
    expect(view?.widgets.map((w) => w.metric)).toEqual(["monthly_revenue", "top_products"]);
    expect((await listDashboards(TEST_WORKSPACE_ID)).find((d) => d.id === id)?.widgetCount).toBe(2);
  });

  test("a widget re-runs against current data when rendered", async () => {
    const spec = await renderWidget({ metric: "top_products", chartType: "bar", limit: 3 });

    expect(spec.points).toHaveLength(3);
  });

  test("another workspace cannot see, change or pin to it", async () => {
    const id = await make(TEST_WORKSPACE_ID, "Private");

    expect(await getDashboard(OTHER_WORKSPACE_ID, id)).toBeNull();
    expect((await listDashboards(OTHER_WORKSPACE_ID)).some((d) => d.id === id)).toBe(false);
    expect(await addWidget(OTHER_WORKSPACE_ID, id, LINE)).toBeNull();
    expect(await deleteDashboard(OTHER_WORKSPACE_ID, id)).toBe(false);
    expect(await getDashboard(TEST_WORKSPACE_ID, id)).not.toBeNull();
  });

  test("caps the number of charts", async () => {
    const id = await make(TEST_WORKSPACE_ID, "Crowded");
    for (let i = 0; i < MAX_WIDGETS_PER_DASHBOARD; i++) await addWidget(TEST_WORKSPACE_ID, id, LINE);

    await expect(addWidget(TEST_WORKSPACE_ID, id, LINE)).rejects.toThrow(DashboardLimitError);
  });

  test("removes a widget, and deleting the dashboard removes its widgets", async () => {
    const id = await make(TEST_WORKSPACE_ID, "Short lived");
    const widgetId = await addWidget(TEST_WORKSPACE_ID, id, LINE);

    expect(await removeWidget(TEST_WORKSPACE_ID, id, widgetId ?? "")).toBe(true);
    expect(await removeWidget(TEST_WORKSPACE_ID, id, widgetId ?? "")).toBe(false);
    await addWidget(TEST_WORKSPACE_ID, id, LINE);
    expect(await deleteDashboard(TEST_WORKSPACE_ID, id)).toBe(true);
    expect(await getDashboard(TEST_WORKSPACE_ID, id)).toBeNull();
  });

  test("renders for a share link inside the link's own workspace only", async () => {
    const id = await make(TEST_WORKSPACE_ID, "Shared");
    await addWidget(TEST_WORKSPACE_ID, id, { metric: "top_products", chartType: "bar", limit: 2 });
    const { token } = await createShareLink(TEST_WORKSPACE_ID, id, null);

    const target = await resolveShareLink(token);
    const spec = await runWithWorkspace(target?.workspaceId ?? OTHER_WORKSPACE_ID, () => renderWidget({ metric: "top_products", chartType: "bar", limit: 2 }));

    expect(target).toEqual({ workspaceId: TEST_WORKSPACE_ID, dashboardId: id });
    expect(spec.points).toHaveLength(2);
  });

  describe("share links", () => {
    test("stores only a hash and expires after the set period", async () => {
      const id = await make(TEST_WORKSPACE_ID, "Links");
      const now = new Date("2026-01-01T00:00:00Z");

      const { token, record } = await createShareLink(TEST_WORKSPACE_ID, id, null, now);

      expect(token.startsWith("bish_")).toBe(true);
      expect(record.id).toBe(hashShareToken(token).slice(0, 12));
      expect(record.expiresAt.getTime() - now.getTime()).toBe(SHARE_LINK_DAYS * 86_400_000);
    });

    test("an expired link stops working", async () => {
      const id = await make(TEST_WORKSPACE_ID, "Old link");
      const { token } = await createShareLink(TEST_WORKSPACE_ID, id, null, new Date("2020-01-01T00:00:00Z"));

      expect(await resolveShareLink(token)).toBeNull();
    });

    test("a revoked link stops working, and only its own workspace can revoke it", async () => {
      const id = await make(TEST_WORKSPACE_ID, "Revoke me");
      const { token, record } = await createShareLink(TEST_WORKSPACE_ID, id, null);

      expect(await revokeShareLink(OTHER_WORKSPACE_ID, id, record.id)).toBe(false);
      expect(await resolveShareLink(token)).not.toBeNull();
      expect(await revokeShareLink(TEST_WORKSPACE_ID, id, record.id)).toBe(true);
      expect(await resolveShareLink(token)).toBeNull();
      expect(await revokeShareLink(TEST_WORKSPACE_ID, id, record.id)).toBe(false);
      expect((await listShareLinks(TEST_WORKSPACE_ID, id))[0].revokedAt).not.toBeNull();
    });

    test.each(["", "bish_", "bish_nope", "biak_abc", "x".repeat(200)])("rejects the guess %j", async (guess) => {
      expect(await resolveShareLink(guess)).toBeNull();
    });

    test("revoke ignores ids that are not hex prefixes", async () => {
      const id = await make(TEST_WORKSPACE_ID, "Wildcards");
      await createShareLink(TEST_WORKSPACE_ID, id, null);

      expect(await revokeShareLink(TEST_WORKSPACE_ID, id, "%")).toBe(false);
      expect(await revokeShareLink(TEST_WORKSPACE_ID, id, "%%%%%%%%%%%%")).toBe(false);
    });
  });

  test("cleanup", async () => {
    for (const { workspaceId, id } of created) await deleteDashboard(workspaceId, id);
    expect(await listDashboards(TEST_WORKSPACE_ID)).toEqual([]);
  });
});

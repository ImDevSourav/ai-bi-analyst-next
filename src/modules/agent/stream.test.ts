import { convertReadableStreamToArray } from "ai/test";
import { describe, expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import golden from "../analytics/__fixtures__/golden.json";
import { chunkWords, createAnalystStream } from "./stream";

describe("chunkWords", () => {
  test("splits into small chunks and loses nothing, including newlines", () => {
    const text = "Monthly revenue:\n- 2026-01: 10.00\n- 2026-02: 20.00";

    const chunks = chunkWords(text);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(text);
  });

  test("returns nothing for empty text", () => {
    expect(chunkWords("")).toEqual([]);
  });
});

describeWithDb("createAnalystStream", () => {
  test("streams progress, chart, verified text and metadata in order", async () => {
    const chunks = await convertReadableStreamToArray(
      createAnalystStream("Show me monthly revenue as a chart", [], null),
    );
    const types = chunks.map((c) => c.type);
    const text = chunks.flatMap((c) => (c.type === "text-delta" ? [c.delta] : [])).join("");
    const chart = chunks.find((c) => c.type === "data-chart");
    const meta = chunks.find((c) => c.type === "data-meta");

    expect(types.indexOf("data-status")).toBeLessThan(types.indexOf("text-start"));
    expect(types.indexOf("data-chart")).toBeLessThan(types.indexOf("text-start"));
    expect(types.at(-1)).not.toBe("error");
    expect(text).toContain("monthly revenue");
    expect(chart && "data" in chart && (chart.data as { points: unknown[] }).points).toHaveLength(
      golden.monthly_revenue.length,
    );
    expect(meta && "data" in meta && (meta.data as { mode: string }).mode).toBe("fallback");
  });

  test("reports which tool is running as transient status parts", async () => {
    const chunks = await convertReadableStreamToArray(createAnalystStream("total revenue?", [], null));
    const statuses = chunks.flatMap((c) => (c.type === "data-status" ? [(c.data as { type: string }).type] : []));

    expect(statuses).toEqual(["thinking", "tool-start", "tool-result"]);
  });
});

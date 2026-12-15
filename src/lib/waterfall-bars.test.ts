import { describe, expect, test } from "vitest";

import { toWaterfallBars } from "./waterfall-bars";

describe("toWaterfallBars", () => {
  const bars = toWaterfallBars([
    { label: "Sep", value: 100, kind: "total" },
    { label: "Toys", value: -30, kind: "change" },
    { label: "Books", value: 10, kind: "change" },
    { label: "Oct", value: 80, kind: "total" },
  ]);

  test("totals stand on the axis", () => {
    expect(bars[0]).toMatchObject({ base: 0, size: 100, tone: "total" });
    expect(bars[3]).toMatchObject({ base: 0, size: 80, tone: "total" });
  });

  test("a loss hangs from the running total down", () => {
    expect(bars[1]).toMatchObject({ base: 70, size: 30, tone: "loss", value: -30 });
  });

  test("a gain rises from where the previous step ended", () => {
    expect(bars[2]).toMatchObject({ base: 70, size: 10, tone: "gain" });
  });

  test("the last change ends exactly at the closing total", () => {
    expect(bars[2].base + bars[2].size).toBe(80);
  });
});

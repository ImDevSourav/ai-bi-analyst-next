import { describe, expect, test } from "vitest";

import { parseNumbers, segmentNumbers, ungroundedNumbers } from "./guard";

describe("parseNumbers", () => {
  test("handles thousands separators, percents and K/M suffixes", () => {
    expect(parseNumbers("revenue 1,234.50 and 12% and 1.2M")).toEqual([1234.5, 12, 1_200_000]);
  });

  test("ignores ISO dates", () => {
    expect(parseNumbers("in 2026-10 we sold")).toEqual([]);
  });

  test("ignores written dates", () => {
    expect(parseNumbers("as of October 31, 2026 and 1st Mar 2026, revenue 10")).toEqual([10]);
  });

  test("keeps negative numbers", () => {
    expect(parseNumbers("down -17.2%")).toEqual([-17.2]);
  });
});

describe("ungroundedNumbers", () => {
  test("accepts grounded and display-rounded numbers", () => {
    const data = { revenue: 1953234.0, pct: -17.2 };

    expect(ungroundedNumbers("Revenue was 1,953,234.00 (-17.2%), about 1.95M", [data])).toEqual([]);
  });

  test("flags a made-up number", () => {
    expect(ungroundedNumbers("Revenue was 2,500,000", [{ revenue: 1953234.0 }])).toEqual([2_500_000]);
  });

  test("allows numbers the user typed", () => {
    expect(ungroundedNumbers("Here are the top 15", [], "show top 15 products")).toEqual([]);
  });

  test("allows small counts and years", () => {
    expect(ungroundedNumbers("The top 5 in 2026", [])).toEqual([]);
  });

  test("finds numbers inside nested tool output and string values", () => {
    const sources = [{ rows: [{ detail: "orders went from 120 to 95" }] }];

    expect(ungroundedNumbers("Orders fell from 120 to 95", sources)).toEqual([]);
  });

  test("a 5% rounding gap is accepted only for large numbers", () => {
    expect(ungroundedNumbers("about 1.9M", [{ v: 1_953_234 }])).toEqual([]);
    expect(ungroundedNumbers("revenue 96", [{ v: 100 }])).toEqual([96]);
  });
});

describe("segmentNumbers", () => {
  test("marks only the figures that match the data", () => {
    const segments = segmentNumbers("Revenue was 1,234.50 across 99 orders.", [{ revenue: 1234.5 }]);

    expect(segments.filter((s) => s.grounded).map((s) => s.text)).toEqual(["1,234.50"]);
    expect(segments.map((s) => s.text).join("")).toBe("Revenue was 1,234.50 across 99 orders.");
  });

  test("never marks digits inside a date", () => {
    const segments = segmentNumbers("In 2026-10 revenue was 10.", [{ month: "2026-10", revenue: 10 }]);

    expect(segments.filter((s) => s.grounded).map((s) => s.text)).toEqual(["10"]);
  });

  test("returns plain text unchanged when nothing matches", () => {
    expect(segmentNumbers("nothing to see", [])).toEqual([{ text: "nothing to see", grounded: false }]);
  });

  test("does not mark the numbers that start a numbered list", () => {
    const text = "Top 2:\n1. Alpha: 10.50\n2. Beta: 7.25";

    const marked = segmentNumbers(text, [{ a: 1, b: 2, c: 10.5, d: 7.25 }]).filter((s) => s.grounded);

    expect(marked.map((s) => s.text)).toEqual(["2", "10.50", "7.25"]);
  });
});

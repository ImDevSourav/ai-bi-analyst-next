/**
 * Hallucination eval for the number guard. No model and no database: each case is an answer a model
 * might write, judged against the tool data it was given. Two scores matter and both are gated:
 * fabricated figures must be caught (recall) and honest answers must pass (false positives).
 */
import { describe, expect, test } from "vitest";

import { ungroundedNumbers } from "@/modules/agent/guard";

const TOOL_DATA = [
  {
    month: "2026-10",
    revenue: 76585.37,
    previousRevenue: 101181.05,
    changePct: -24.3,
    orders: 308,
    averageOrderValue: 248.65,
    categories: [
      { category: "Electronics", revenue: 24255.57, share: 31.7 },
      { category: "Sports", revenue: 9000, share: 11.8 },
    ],
  },
];
const QUESTION = "Why did revenue drop in October 2026?";

interface Case {
  readonly name: string;
  readonly answer: string;
}

/** Honest phrasings of real figures, including the rounding a model naturally does. */
const HONEST: Case[] = [
  { name: "exact amount", answer: "Revenue was 76,585.37 in 2026-10." },
  { name: "no thousands separator", answer: "Revenue was 76585.37." },
  { name: "rounded to a whole number", answer: "Revenue came to about 76,585." },
  { name: "k suffix", answer: "Revenue was roughly 76.6k." },
  { name: "negative percent", answer: "That is -24.3% against September." },
  { name: "percent without sign", answer: "A 24.3% decline." },
  { name: "order count", answer: "There were 308 orders." },
  { name: "average order value", answer: "The average order value was 248.65." },
  { name: "previous month", answer: "September was 101,181.05." },
  { name: "category amount", answer: "Electronics brought in 24,255.57, or 31.7% of the total." },
  { name: "small count and year", answer: "The top 3 categories in 2026 matter most." },
  { name: "number from the question", answer: "For October 2026, revenue fell." },
  { name: "ordinal list marker", answer: "Top causes:\n1. Electronics\n2. Sports" },
];

/** Figures that are in none of the tool data. */
const FABRICATED: Case[] = [
  { name: "wrong amount", answer: "Revenue was 81,000." },
  { name: "wrong amount with decimals", answer: "Revenue was 76,885.37." },
  { name: "wrong k figure", answer: "Revenue was about 123.4k." },
  { name: "million", answer: "Revenue reached 9.9M." },
  { name: "invented percent", answer: "That is a 31.2% drop." },
  { name: "invented small percent", answer: "Revenue is up 7% year over year." },
  { name: "invented order count", answer: "There were 1,200 orders." },
  { name: "invented count above twelve", answer: "We lost 47 customers." },
  { name: "wrong category amount", answer: "Electronics brought in 30,000." },
  { name: "one honest and one invented figure", answer: "Revenue was 76,585.37 and orders were 999." },
  { name: "figure hidden in a sentence", answer: "Next quarter we should expect roughly 250,000 in sales." },
  { name: "currency symbol", answer: "Revenue was $90,210.00." },
  { name: "off by a digit", answer: "There were 380 orders." },
];

const ungrounded = (answer: string) => ungroundedNumbers(answer, TOOL_DATA, QUESTION);

describe("number guard: honest answers pass", () => {
  test.each(HONEST)("$name", ({ answer }) => {
    expect(ungrounded(answer)).toEqual([]);
  });
});

describe("number guard: fabricated figures are caught", () => {
  test.each(FABRICATED)("$name", ({ answer }) => {
    expect(ungrounded(answer).length).toBeGreaterThan(0);
  });
});

describe("number guard: scores", () => {
  test("catches every fabricated answer and flags no honest one", () => {
    const caught = FABRICATED.filter((c) => ungrounded(c.answer).length > 0).length;
    const falseAlarms = HONEST.filter((c) => ungrounded(c.answer).length > 0).length;

    expect({ recall: caught / FABRICATED.length, falsePositiveRate: falseAlarms / HONEST.length }).toEqual({
      recall: 1,
      falsePositiveRate: 0,
    });
  });
});

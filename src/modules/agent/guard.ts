/**
 * Numeric grounding check.
 *
 * Every number the LLM writes must match (within rounding) some number that
 * came back from a tool. Years, small counts like "top 5" and numbers the user
 * typed are allowed. Anything else is treated as invented.
 */
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";

const DATE_PATTERN = new RegExp(
  [
    "\\b\\d{4}-\\d{2}(?:-\\d{2})?\\b", // 2026-10 / 2026-10-31
    `\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, // October 31, 2026
    `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\s+\\d{4}\\b`, // 31 October 2026
  ].join("|"),
  "gi",
);
const NUMBER_PATTERN = /(?<![\w.])-?\d[\d,]*(?:\.\d+)?\s*(?:[kKmM](?![a-zA-Z]))?(?:%|\s+percent\b)?/g;

const THOUSAND = 1_000;
const MILLION = 1_000_000;
const FLOAT_SLACK = 1e-9;
const SMALL_COUNT_MAX = 12;
const YEAR_MIN = 2000;
const YEAR_MAX = 2100;

/** A figure as written: its value, how precisely it was written, and whether it is a percentage. */
export interface StatedNumber {
  readonly value: number;
  /** The size of one step in the last digit written: "76.6k" is 100, "248.65" is 0.01. */
  readonly unit: number;
  readonly percent: boolean;
  /** Written with a k or m suffix, so it is a rounded display of a larger figure. */
  readonly abbreviated: boolean;
}

export function parseStatedNumbers(text: string): StatedNumber[] {
  const withoutDates = (text ?? "").replace(DATE_PATTERN, " "); // dates aren't metrics
  const stated: StatedNumber[] = [];
  for (const raw of withoutDates.match(NUMBER_PATTERN) ?? []) {
    const percent = /%|percent/i.test(raw);
    let digits = raw.replace(/,/g, "").replace(/%|\s+percent/gi, "").trim();
    let multiplier = 1;
    const suffix = digits.slice(-1).toLowerCase();
    if (suffix === "k") multiplier = THOUSAND;
    if (suffix === "m") multiplier = MILLION;
    if (multiplier !== 1) digits = digits.slice(0, -1);
    digits = digits.trim();
    const value = Number(digits);
    if (!Number.isFinite(value)) continue;
    const decimals = digits.includes(".") ? digits.split(".")[1].length : 0;
    stated.push({ value: value * multiplier, unit: multiplier * 10 ** -decimals, percent, abbreviated: multiplier !== 1 });
  }
  return stated;
}

export function parseNumbers(text: string): number[] {
  return parseStatedNumbers(text).map((n) => n.value);
}

export function collectNumbers(value: unknown, found: Set<number> = new Set()): Set<number> {
  if (typeof value === "number" && Number.isFinite(value)) {
    found.add(value);
    found.add(Math.abs(value));
  } else if (typeof value === "string") {
    for (const n of parseNumbers(value)) {
      found.add(n);
      found.add(Math.abs(n));
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, found);
  } else if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) collectNumbers(item, found);
  }
  return found;
}

/**
 * A stated figure must match the data to the precision it was written with: "248.65" must equal
 * 248.65 and "76,585" may be a rounded 76,585.37. Abbreviations ("76.6k") get one full unit, since
 * models round or truncate them freely. Looser matching would let a near-miss like 76,885 through.
 */
function isClose(stated: StatedNumber, known: number): boolean {
  const tolerance = stated.abbreviated ? stated.unit : stated.unit / 2;
  return Math.abs(stated.value - known) <= tolerance + FLOAT_SLACK;
}

const isAlwaysAllowed = (n: StatedNumber) =>
  !n.percent && Number.isInteger(n.value) && ((n.value >= 0 && n.value <= SMALL_COUNT_MAX) || (n.value >= YEAR_MIN && n.value <= YEAR_MAX));

/** Numbers in `answer` that appear in neither the tool results nor the question. */
export function ungroundedNumbers(
  answer: string,
  sources: readonly unknown[],
  question = "",
): number[] {
  const known = [...collectNumbers(sources)];
  const allowed = new Set(parseNumbers(question));
  return parseStatedNumbers(answer)
    .filter((n) => !allowed.has(n.value) && !isAlwaysAllowed(n) && !known.some((v) => isClose(n, v)))
    .map((n) => n.value);
}

export interface TextSegment {
  readonly text: string;
  /** True for a number that matches a value in the data (within display rounding). */
  readonly grounded: boolean;
}

/** Split text so the UI can mark each figure that is backed by the data. */
export function segmentNumbers(text: string, sources: readonly unknown[]): TextSegment[] {
  const known = [...collectNumbers(sources)];
  const dateSpans = [...text.matchAll(DATE_PATTERN)].map((m) => [m.index, m.index + m[0].length] as const);
  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(NUMBER_PATTERN)) {
    const start = match.index;
    const raw = match[0].trimEnd();
    const insideDate = dateSpans.some(([from, to]) => start >= from && start < to);
    const isListMarker = /(^|\n)$/.test(text.slice(0, start)) && /^\d+\.\s/.test(text.slice(start));
    const [value] = parseStatedNumbers(raw);
    if (insideDate || isListMarker || value === undefined || !known.some((v) => isClose(value, v))) continue;
    if (start > cursor) segments.push({ text: text.slice(cursor, start), grounded: false });
    segments.push({ text: raw, grounded: true });
    cursor = start + raw.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), grounded: false });
  return segments;
}

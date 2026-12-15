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
const NUMBER_PATTERN = /(?<![\w.])-?\d[\d,]*(?:\.\d+)?\s*(?:[kKmM](?![a-zA-Z]))?%?/g;

const THOUSAND = 1_000;
const MILLION = 1_000_000;
const SMALL_COUNT_MAX = 12;
const YEAR_MIN = 2000;
const YEAR_MAX = 2100;
const LARGE_NUMBER_THRESHOLD = 1000;
const LARGE_NUMBER_TOLERANCE = 0.05; // "1.95M" for 1,953,234
const SMALL_NUMBER_TOLERANCE = 0.006;
const MIN_ABSOLUTE_TOLERANCE = 0.011;

export function parseNumbers(text: string): number[] {
  const withoutDates = (text ?? "").replace(DATE_PATTERN, " "); // dates aren't metrics
  const numbers: number[] = [];
  for (const raw of withoutDates.match(NUMBER_PATTERN) ?? []) {
    let digits = raw.replace(/,/g, "").replace(/%/g, "").trim();
    let multiplier = 1;
    const suffix = digits.slice(-1).toLowerCase();
    if (suffix === "k") multiplier = THOUSAND;
    if (suffix === "m") multiplier = MILLION;
    if (multiplier !== 1) digits = digits.slice(0, -1);
    const value = Number(digits.trim());
    if (Number.isFinite(value)) numbers.push(value * multiplier);
  }
  return numbers;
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

function isClose(stated: number, known: number): boolean {
  // allow display rounding: 1,953,234 -> "1.95M"
  const tolerance =
    Math.abs(stated) < LARGE_NUMBER_THRESHOLD
      ? Math.max(MIN_ABSOLUTE_TOLERANCE, Math.abs(known) * SMALL_NUMBER_TOLERANCE)
      : Math.abs(known) * LARGE_NUMBER_TOLERANCE;
  return Math.abs(stated - known) <= tolerance;
}

const isAlwaysAllowed = (n: number) =>
  Number.isInteger(n) && ((n >= 0 && n <= SMALL_COUNT_MAX) || (n >= YEAR_MIN && n <= YEAR_MAX));

/** Numbers in `answer` that appear in neither the tool results nor the question. */
export function ungroundedNumbers(
  answer: string,
  sources: readonly unknown[],
  question = "",
): number[] {
  const known = [...collectNumbers(sources)];
  const allowed = new Set(parseNumbers(question));
  return parseNumbers(answer).filter(
    (n) => !allowed.has(n) && !isAlwaysAllowed(n) && !known.some((v) => isClose(n, v)),
  );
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
    const [value] = parseNumbers(raw);
    if (insideDate || isListMarker || value === undefined || !known.some((v) => isClose(value, v))) continue;
    if (start > cursor) segments.push({ text: text.slice(cursor, start), grounded: false });
    segments.push({ text: raw, grounded: true });
    cursor = start + raw.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), grounded: false });
  return segments;
}

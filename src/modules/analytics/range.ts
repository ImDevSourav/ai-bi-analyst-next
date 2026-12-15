import { z } from "zod";

import type { DateRange } from "./common";

const isoDate = z.iso.date();

type Param = string | string[] | undefined;

const first = (value: Param): string | undefined => (Array.isArray(value) ? value[0] : value);

function validDate(value: Param): string | undefined {
  const parsed = isoDate.safeParse(first(value));
  return parsed.success ? parsed.data : undefined;
}

/**
 * Read `start` / `end` from URL search params. Invalid dates are ignored, and a
 * reversed range is dropped entirely, so a hand-edited URL can never break the page.
 */
export function parseRange(params: { start?: Param; end?: Param }): DateRange {
  const start = validDate(params.start);
  const end = validDate(params.end);
  if (start && end && start > end) return {};
  return { start, end };
}

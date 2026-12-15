import type { ChartSpec } from "@/modules/analytics";

const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Spreadsheets run text that starts with = + - or @ as a formula. Labels come from imported
 * data, so they are prefixed with an apostrophe (a leading single quote forces text).
 */
function safeCell(value: string): string {
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function chartToCsv(spec: Pick<ChartSpec, "yLabel" | "points">): string {
  const lines = [`${safeCell("label")},${safeCell(spec.yLabel)}`];
  for (const point of spec.points) lines.push(`${safeCell(point.label)},${point.value}`);
  return `${lines.join("\n")}\n`;
}

export function csvFilename(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "chart"}.csv`;
}

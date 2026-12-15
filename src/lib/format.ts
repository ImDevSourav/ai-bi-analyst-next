const moneyFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const countFormat = new Intl.NumberFormat("en-US");

const MILLION = 1_000_000;
const THOUSAND = 1_000;

export const formatMoney = (x: number): string => moneyFormat.format(x);
export const formatCount = (n: number): string => countFormat.format(n);

/** 1,953,234 -> "1.95M", 12,400 -> "12.40K", 950 -> "950.00" */
export function formatCompact(x: number): string {
  const abs = Math.abs(x);
  if (abs >= MILLION) return `${(x / MILLION).toFixed(2)}M`;
  if (abs >= THOUSAND) return `${(x / THOUSAND).toFixed(2)}K`;
  return formatMoney(x);
}

/** "+12.3%" / "-4.0%" / "n/a" when there is no base to compare with. */
export function formatSignedPct(pct: number | null): string {
  if (pct === null) return "n/a";
  return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
}

/** 2026-10 -> "October 2026" */
export function formatMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** 2026-10 -> "Oct 26" (compact axis labels) */
export function formatMonthShort(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

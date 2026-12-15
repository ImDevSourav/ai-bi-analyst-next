import { expect } from "vitest";

const toCamel = (key: string) => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** Deep-convert snake_case keys (Python output) to camelCase (TypeScript output). */
export function camelize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [toCamel(k), camelize(v)]),
    );
  }
  return value;
}

const MONEY_TOLERANCE = 0.011;

/** Deep equality that tolerates sub-cent differences between float and exact decimal sums. */
export function expectClose(actual: unknown, expected: unknown, at = "$"): void {
  if (typeof expected === "number" && typeof actual === "number") {
    expect(Math.abs(actual - expected), `${at}: ${actual} vs ${expected}`).toBeLessThanOrEqual(
      MONEY_TOLERANCE,
    );
    return;
  }
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual), `${at} should be an array`).toBe(true);
    expect((actual as unknown[]).length, `${at} length`).toBe(expected.length);
    expected.forEach((item, i) => expectClose((actual as unknown[])[i], item, `${at}[${i}]`));
    return;
  }
  if (expected !== null && typeof expected === "object") {
    const actualObject = actual as Record<string, unknown>;
    for (const [key, value] of Object.entries(expected as Record<string, unknown>)) {
      expectClose(actualObject[key], value, `${at}.${key}`);
    }
    return;
  }
  expect(actual, at).toEqual(expected);
}

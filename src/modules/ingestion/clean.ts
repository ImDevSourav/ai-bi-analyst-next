/**
 * Pure cleaning rules for the four commerce tables (no I/O, no mutation).
 * Ported 1:1 from the Python pipeline so results can be parity-tested:
 *
 * - exact duplicate rows dropped, then duplicate primary keys (keep first)
 * - text trimmed, status lower-cased
 * - unparseable dates -> row dropped
 * - missing city -> "Unknown", missing email kept as null
 * - missing product price -> median price of its category
 * - missing item unit price -> product list price
 * - quantity <= 0 -> row dropped
 * - rows pointing at unknown customers/products/orders -> dropped
 */
import { ORDER_STATUSES } from "@/server/db/schema";

export type RawRow = Readonly<Record<string, string | undefined>>;
export type RawTables = Readonly<
  Record<"customers" | "products" | "orders" | "order_items", readonly RawRow[]>
>;

export interface CleanCustomer {
  readonly id: number;
  readonly name: string;
  readonly email: string | null;
  readonly city: string;
  readonly signupDate: string;
}
export interface CleanProduct {
  readonly id: number;
  readonly name: string;
  readonly category: string;
  readonly price: number;
}
export interface CleanOrder {
  readonly id: number;
  readonly customerId: number;
  readonly orderDate: string;
  readonly status: string;
}
export interface CleanOrderItem {
  readonly id: number;
  readonly orderId: number;
  readonly productId: number;
  readonly quantity: number;
  readonly unitPrice: number;
}

export type Fixes = Readonly<Record<string, number>>;

export interface QualityReport {
  readonly rowsIn: Readonly<Record<string, number>>;
  readonly rowsOut: Readonly<Record<string, number>>;
  readonly fixes: Fixes;
}

export interface CleanTables {
  readonly customers: readonly CleanCustomer[];
  readonly products: readonly CleanProduct[];
  readonly orders: readonly CleanOrder[];
  readonly orderItems: readonly CleanOrderItem[];
}

interface Step<T> {
  readonly rows: readonly T[];
  readonly fixes: Fixes;
}

const NA_VALUES = new Set([
  "", "#N/A", "#N/A N/A", "#NA", "-1.#IND", "-1.#QNAN", "-NaN", "-nan",
  "1.#IND", "1.#QNAN", "<NA>", "N/A", "NA", "NULL", "NaN", "None", "n/a",
  "nan", "null",
]);
const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const isMissing = (value: string | undefined): value is undefined =>
  value === undefined || NA_VALUES.has(value);

export function parseNumber(value: string | undefined): number | null {
  if (isMissing(value)) return null;
  const trimmed = value.trim();
  return NUMBER_PATTERN.test(trimmed) ? Number(trimmed) : null;
}

export function parseIsoDate(value: string | undefined): string | null {
  if (isMissing(value)) return null;
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  const valid =
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;
  return valid ? value : null;
}

export function roundTo(value: number, digits: number): number {
  const rounded = Number(value.toFixed(digits));
  return rounded === 0 ? 0 : rounded;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const mergeFixes = (...all: readonly Fixes[]): Fixes =>
  all.reduce<Record<string, number>>((acc, fixes) => {
    for (const [key, n] of Object.entries(fixes)) acc[key] = (acc[key] ?? 0) + n;
    return acc;
  }, {});

const fix = (key: string, n: number): Fixes => (n > 0 ? { [key]: n } : {});

function dedupe<T>(
  rows: readonly T[],
  rowSignature: (row: T) => string,
  keyOf: (row: T) => string,
  name: string,
): Step<T> {
  const seenRows = new Set<string>();
  const distinct = rows.filter((row) => {
    const signature = rowSignature(row);
    if (seenRows.has(signature)) return false;
    seenRows.add(signature);
    return true;
  });
  const seenKeys = new Set<string>();
  const unique = distinct.filter((row) => {
    const key = keyOf(row);
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    return true;
  });
  return {
    rows: unique,
    fixes: mergeFixes(
      fix(`${name}_duplicate_rows`, rows.length - distinct.length),
      fix(`${name}_duplicate_ids`, distinct.length - unique.length),
    ),
  };
}

const signatureOf = (values: readonly (string | number | null | undefined)[]) =>
  JSON.stringify(values.map((v) => (v === undefined || v === "" ? null : v)));

const normalizedText = (value: string | undefined) =>
  isMissing(value) ? null : value.trim();

export function cleanCustomers(raw: readonly RawRow[]): Step<CleanCustomer> {
  const normalized = raw.map((r) => ({
    id: r.customer_id,
    name: (r.name ?? "").trim(),
    email: normalizedText(r.email)?.toLowerCase() ?? null,
    city: r.city,
    signupDate: r.signup_date,
  }));
  const deduped = dedupe(
    normalized,
    (r) => signatureOf([r.id, r.name, r.email, r.city, r.signupDate]),
    (r) => signatureOf([r.id]),
    "customers",
  );
  const missingCity = deduped.rows.filter((r) => isMissing(r.city)).length;

  const rows: CleanCustomer[] = [];
  let badDates = 0;
  for (const r of deduped.rows) {
    const signupDate = parseIsoDate(r.signupDate);
    const id = parseNumber(r.id);
    if (signupDate === null) badDates += 1;
    if (signupDate === null || id === null) continue;
    rows.push({
      id: Math.trunc(id),
      name: r.name,
      email: r.email,
      city: isMissing(r.city) ? "Unknown" : r.city,
      signupDate,
    });
  }
  return {
    rows,
    fixes: mergeFixes(
      deduped.fixes,
      fix("customers_missing_city", missingCity),
      fix("customers_bad_signup_date", badDates),
    ),
  };
}

export function cleanProducts(raw: readonly RawRow[]): Step<CleanProduct> {
  const normalized = raw.map((r) => ({
    id: r.product_id,
    name: (r.name ?? "").trim(),
    category: isMissing(r.category) ? "Uncategorized" : r.category.trim(),
    price: parseNumber(r.price),
  }));
  const deduped = dedupe(
    normalized,
    (r) => signatureOf([r.id, r.name, r.category, r.price]),
    (r) => signatureOf([r.id]),
    "products",
  );

  const pricesByCategory = new Map<string, number[]>();
  for (const r of deduped.rows) {
    if (r.price === null) continue;
    pricesByCategory.set(r.category, [...(pricesByCategory.get(r.category) ?? []), r.price]);
  }

  const rows: CleanProduct[] = [];
  let missingPrice = 0;
  for (const r of deduped.rows) {
    if (r.price === null) missingPrice += 1;
    const filled = r.price ?? median(pricesByCategory.get(r.category) ?? []);
    const id = parseNumber(r.id);
    if (filled === null || id === null) continue;
    rows.push({ id: Math.trunc(id), name: r.name, category: r.category, price: roundTo(filled, 2) });
  }
  return { rows, fixes: mergeFixes(deduped.fixes, fix("products_missing_price", missingPrice)) };
}

export function cleanOrders(
  raw: readonly RawRow[],
  customerIds: ReadonlySet<number>,
): Step<CleanOrder> {
  const normalized = raw.map((r) => ({
    id: r.order_id,
    customerId: r.customer_id,
    orderDate: r.order_date,
    status: isMissing(r.status) ? "nan" : r.status.trim().toLowerCase(),
  }));
  const deduped = dedupe(
    normalized,
    (r) => signatureOf([r.id, r.customerId, r.orderDate, r.status]),
    (r) => signatureOf([r.id]),
    "orders",
  );

  const rows: CleanOrder[] = [];
  let badDate = 0;
  let badStatus = 0;
  let unknownCustomer = 0;
  for (const r of deduped.rows) {
    const orderDate = parseIsoDate(r.orderDate);
    const statusOk = (ORDER_STATUSES as readonly string[]).includes(r.status);
    const customerId = parseNumber(r.customerId);
    const orphan = customerId === null || !customerIds.has(customerId);
    if (orderDate === null) badDate += 1;
    if (!statusOk) badStatus += 1;
    if (orphan && orderDate !== null && statusOk) unknownCustomer += 1;
    const id = parseNumber(r.id);
    if (orderDate === null || !statusOk || orphan || id === null) continue;
    rows.push({ id: Math.trunc(id), customerId, orderDate, status: r.status });
  }
  return {
    rows,
    fixes: mergeFixes(
      deduped.fixes,
      fix("orders_bad_date", badDate),
      fix("orders_bad_status", badStatus),
      fix("orders_unknown_customer", unknownCustomer),
    ),
  };
}

export function cleanOrderItems(
  raw: readonly RawRow[],
  orderIds: ReadonlySet<number>,
  listPrices: ReadonlyMap<number, number>,
): Step<CleanOrderItem> {
  const deduped = dedupe(
    raw,
    (r) => signatureOf([r.order_item_id, r.order_id, r.product_id, r.quantity, r.unit_price]),
    (r) => signatureOf([r.order_item_id]),
    "items",
  );

  const rows: CleanOrderItem[] = [];
  let badQuantity = 0;
  let unknownProduct = 0;
  let unknownOrder = 0;
  let missingUnitPrice = 0;
  for (const r of deduped.rows) {
    const quantity = parseNumber(r.quantity);
    if (quantity === null || quantity <= 0) {
      badQuantity += 1;
      continue;
    }
    const productId = parseNumber(r.product_id);
    const orderId = parseNumber(r.order_id);
    const productKnown = productId !== null && listPrices.has(productId);
    const orderKnown = orderId !== null && orderIds.has(orderId);
    if (!productKnown) unknownProduct += 1;
    if (productKnown && !orderKnown) unknownOrder += 1;
    if (!productKnown || !orderKnown) continue;

    const given = parseNumber(r.unit_price);
    if (given === null) missingUnitPrice += 1;
    const id = parseNumber(r.order_item_id);
    if (id === null) continue;
    rows.push({
      id: Math.trunc(id),
      orderId,
      productId,
      quantity: Math.trunc(quantity),
      unitPrice: given ?? (listPrices.get(productId) as number),
    });
  }
  return {
    rows,
    fixes: mergeFixes(
      deduped.fixes,
      fix("items_bad_quantity", badQuantity),
      fix("items_unknown_product", unknownProduct),
      fix("items_unknown_order", unknownOrder),
      fix("items_missing_unit_price", missingUnitPrice),
    ),
  };
}

export function cleanAll(raw: RawTables): { clean: CleanTables; report: QualityReport } {
  const customers = cleanCustomers(raw.customers);
  const products = cleanProducts(raw.products);
  const orders = cleanOrders(raw.orders, new Set(customers.rows.map((c) => c.id)));
  const items = cleanOrderItems(
    raw.order_items,
    new Set(orders.rows.map((o) => o.id)),
    new Map(products.rows.map((p) => [p.id, p.price])),
  );
  const clean: CleanTables = {
    customers: customers.rows,
    products: products.rows,
    orders: orders.rows,
    orderItems: items.rows,
  };
  const report: QualityReport = {
    rowsIn: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.length])),
    rowsOut: {
      customers: clean.customers.length,
      products: clean.products.length,
      orders: clean.orders.length,
      order_items: clean.orderItems.length,
    },
    fixes: mergeFixes(customers.fixes, products.fixes, orders.fixes, items.fixes),
  };
  return { clean, report };
}

/**
 * Column mapping: which column in the user's file feeds each field we need.
 * Files from real systems rarely use our column names, so we suggest a mapping from
 * the headers (exact names, then common aliases) and let the user correct it.
 */
import type { RawRow } from "./clean";

export const ENTITIES = ["customers", "products", "orders", "order_items"] as const;
export type Entity = (typeof ENTITIES)[number];

export const ENTITY_LABELS: Record<Entity, string> = {
  customers: "Customers",
  products: "Products",
  orders: "Orders",
  order_items: "Order items",
};

export interface FieldSpec {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly aliases: readonly string[];
}

export const FIELDS: Record<Entity, readonly FieldSpec[]> = {
  customers: [
    { key: "customer_id", label: "Customer ID", required: true, aliases: ["id", "cust_id", "cust_no", "customer_no", "customer_number", "client_id"] },
    { key: "name", label: "Name", required: true, aliases: ["customer_name", "full_name"] },
    { key: "email", label: "Email", required: false, aliases: ["email_address", "e_mail"] },
    { key: "city", label: "City", required: false, aliases: ["town", "location"] },
    { key: "signup_date", label: "Signup date", required: true, aliases: ["signup", "joined", "joined_at", "created_at", "registered", "registration_date"] },
  ],
  products: [
    { key: "product_id", label: "Product ID", required: true, aliases: ["id", "sku", "item_id"] },
    { key: "name", label: "Name", required: true, aliases: ["product", "product_name", "item", "item_name", "title"] },
    { key: "category", label: "Category", required: false, aliases: ["product_category", "department", "dept", "type"] },
    { key: "price", label: "List price", required: true, aliases: ["list_price", "unit_price", "retail_price"] },
  ],
  orders: [
    { key: "order_id", label: "Order ID", required: true, aliases: ["id", "order_number", "order_no"] },
    { key: "customer_id", label: "Customer ID", required: true, aliases: ["customer", "cust_id", "client_id"] },
    { key: "order_date", label: "Order date", required: true, aliases: ["date", "ordered_at", "placed_on", "placed_at", "created_at", "purchase_date"] },
    { key: "status", label: "Status", required: true, aliases: ["order_status", "state"] },
  ],
  order_items: [
    { key: "order_item_id", label: "Line ID", required: true, aliases: ["id", "line", "line_no", "line_id", "item_id", "line_item_id"] },
    { key: "order_id", label: "Order ID", required: true, aliases: ["order", "order_number", "order_no"] },
    { key: "product_id", label: "Product ID", required: true, aliases: ["product", "sku"] },
    { key: "quantity", label: "Quantity", required: true, aliases: ["qty", "units", "count"] },
    { key: "unit_price", label: "Unit price", required: false, aliases: ["price", "item_price", "line_price"] },
  ],
};

/** field key -> header in the file (null = not provided) */
export type EntityMapping = Record<string, string | null>;
export type ImportMapping = Record<Entity, EntityMapping>;

const normalize = (header: string): string => header.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Best guess for each field, never using one column twice. */
export function suggestMapping(entity: Entity, headers: readonly string[]): EntityMapping {
  const taken = new Set<string>();
  const mapping: EntityMapping = {};
  for (const field of FIELDS[entity]) {
    const wanted = [field.key, ...field.aliases].map(normalize);
    // exact name wins over an alias, so "customer_id" beats "id" when both exist
    const match = wanted
      .flatMap((name) => headers.filter((h) => normalize(h) === name))
      .find((h) => !taken.has(h));
    mapping[field.key] = match ?? null;
    if (match) taken.add(match);
  }
  return mapping;
}

/** Human-readable problems with a mapping; empty means it can be imported. */
export function validateMapping(entity: Entity, mapping: EntityMapping, headers: readonly string[]): string[] {
  const problems: string[] = [];
  const used = new Map<string, string>();
  for (const field of FIELDS[entity]) {
    const column = mapping[field.key] ?? null;
    if (column === null) {
      if (field.required) problems.push(`${ENTITY_LABELS[entity]}: choose a column for "${field.label}"`);
      continue;
    }
    if (!headers.includes(column)) {
      problems.push(`${ENTITY_LABELS[entity]}: the file has no column "${column}"`);
      continue;
    }
    const other = used.get(column);
    if (other) problems.push(`${ENTITY_LABELS[entity]}: "${column}" is used for both "${other}" and "${field.label}"`);
    else used.set(column, field.label);
  }
  return problems;
}

/** Re-key each row by our field names so it can go through the cleaning rules. */
export function applyMapping(entity: Entity, rows: readonly RawRow[], mapping: EntityMapping): RawRow[] {
  return rows.map((row) =>
    Object.fromEntries(
      FIELDS[entity].map((field) => {
        const column = mapping[field.key];
        return [field.key, column ? row[column] : undefined];
      }),
    ),
  );
}

import { readFileSync } from "node:fs";
import path from "node:path";

import { parse } from "csv-parse/sync";

import type { Database } from "@/server/db/client";
import { customers, orderItems, orders, products } from "@/server/db/schema";

import { cleanAll, type QualityReport, type RawRow, type RawTables } from "./clean";

const TABLE_FILES = ["customers", "products", "orders", "order_items"] as const;
const INSERT_CHUNK_SIZE = 1000;

export function readRawTables(directory: string): RawTables {
  const entries = TABLE_FILES.map((name) => {
    const file = path.join(directory, `${name}.csv`);
    let content: string;
    try {
      content = readFileSync(file, "utf8");
    } catch (error) {
      throw new Error(`missing raw file ${file}`, { cause: error });
    }
    const rows = parse(content, { columns: true, skip_empty_lines: true }) as RawRow[];
    return [name, rows] as const;
  });
  return Object.fromEntries(entries) as unknown as RawTables;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Replace all commerce data with the cleaned contents of a CSV folder. */
export async function seedFromDirectory(
  directory: string,
  db: Database,
): Promise<QualityReport> {
  const { clean, report } = cleanAll(readRawTables(directory));

  await db.transaction(async (tx) => {
    await tx.delete(orderItems);
    await tx.delete(orders);
    await tx.delete(products);
    await tx.delete(customers);

    for (const rows of chunk(clean.customers, INSERT_CHUNK_SIZE)) {
      await tx.insert(customers).values([...rows]);
    }
    for (const rows of chunk(clean.products, INSERT_CHUNK_SIZE)) {
      await tx.insert(products).values(rows.map((p) => ({ ...p, price: p.price.toFixed(2) })));
    }
    for (const rows of chunk(clean.orders, INSERT_CHUNK_SIZE)) {
      await tx.insert(orders).values([...rows]);
    }
    for (const rows of chunk(clean.orderItems, INSERT_CHUNK_SIZE)) {
      await tx
        .insert(orderItems)
        .values(rows.map((i) => ({ ...i, unitPrice: i.unitPrice.toFixed(2) })));
    }
  });

  return report;
}

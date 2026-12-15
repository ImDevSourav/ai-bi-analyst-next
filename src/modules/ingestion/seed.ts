import { readFileSync } from "node:fs";
import path from "node:path";

import { parse } from "csv-parse/sync";
import { sql } from "drizzle-orm";

import { getRawDb, withWorkspaceTx } from "@/server/db/client";
import { customers, orderItems, orders, products } from "@/server/db/schema";

import { cleanAll, type CleanTables, type QualityReport, type RawRow, type RawTables } from "./clean";

const TABLE_FILES = ["customers", "products", "orders", "order_items"] as const;
const INSERT_CHUNK_SIZE = 1000;

export const SAMPLE_DATA_DIRECTORY = path.resolve(process.cwd(), "data", "seed");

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

/**
 * Fresh rows have no planner statistics, and the joins in every analytics query can take seconds
 * until autovacuum analyses them. Doing it here keeps the first dashboard after an import fast.
 * Best effort: it needs the MAINTAIN privilege (PostgreSQL 17+), and a miss only means a slow first view.
 */
async function refreshPlannerStatistics(): Promise<void> {
  try {
    await getRawDb().execute(sql.raw("ANALYZE customers, products, orders, order_items"));
  } catch (error) {
    console.warn("could not refresh planner statistics:", error instanceof Error ? error.message : error);
  }
}

/** Replace a workspace's commerce data with `clean`, atomically. Other workspaces are untouched. */
export async function replaceWorkspaceData(workspaceId: string, clean: CleanTables): Promise<void> {
  await withWorkspaceTx(workspaceId, async (tx) => {
    // Row-level security limits each delete to this workspace.
    await tx.delete(orderItems);
    await tx.delete(orders);
    await tx.delete(products);
    await tx.delete(customers);

    for (const rows of chunk(clean.customers, INSERT_CHUNK_SIZE)) {
      await tx.insert(customers).values(rows.map((r) => ({ ...r, workspaceId })));
    }
    for (const rows of chunk(clean.products, INSERT_CHUNK_SIZE)) {
      await tx.insert(products).values(rows.map((p) => ({ ...p, workspaceId, price: p.price.toFixed(2) })));
    }
    for (const rows of chunk(clean.orders, INSERT_CHUNK_SIZE)) {
      await tx.insert(orders).values(rows.map((r) => ({ ...r, workspaceId })));
    }
    for (const rows of chunk(clean.orderItems, INSERT_CHUNK_SIZE)) {
      await tx
        .insert(orderItems)
        .values(rows.map((i) => ({ ...i, workspaceId, unitPrice: i.unitPrice.toFixed(2) })));
    }
  });
  await refreshPlannerStatistics();
}

/** Clean the CSVs in `directory` and load them into one workspace. */
export async function seedFromDirectory(
  workspaceId: string,
  directory: string = SAMPLE_DATA_DIRECTORY,
): Promise<QualityReport> {
  const { clean, report } = cleanAll(readRawTables(directory));
  await replaceWorkspaceData(workspaceId, clean);
  return report;
}

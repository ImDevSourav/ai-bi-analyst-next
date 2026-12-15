/**
 * Query-latency benchmark: loads a synthetic workspace of N orders and times every analyst tool
 * and the dashboard against it, through the same row-level-security path the app uses.
 *
 *   pnpm bench                 # 100,000 orders
 *   pnpm bench -- --orders=500000
 *
 * Needs DATABASE_URL (the app role). It creates a throwaway workspace and removes its data after.
 */
import { performance } from "node:perf_hooks";

import { runTool } from "@/modules/agent/tools";
import { loadDashboard } from "@/modules/analytics";
import type { CleanTables } from "@/modules/ingestion/clean";
import { replaceWorkspaceData } from "@/modules/ingestion/seed";
import { closeDb, getRawDb, runWithWorkspace } from "@/server/db/client";
import { organization } from "@/server/db/schema";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000006";
const WARMUP_RUNS = 3;
const TIMED_RUNS = 20;
const CATEGORIES = ["Electronics", "Home & Kitchen", "Sports", "Beauty", "Toys", "Books", "Grocery", "Fashion"];
const MONTHS_OF_HISTORY = 24;

const ordersArg = process.argv.find((a) => a.startsWith("--orders="));
const ORDERS = ordersArg ? Number(ordersArg.split("=")[1]) : 100_000;
const keep = process.argv.includes("--keep");

/** A small deterministic generator, so two runs measure the same data. */
function lcg(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296) / 4_294_967_296;
}

function synthesise(orderCount: number): CleanTables {
  const random = lcg(42);
  const customerCount = Math.max(100, Math.floor(orderCount / 10));
  const productCount = 300;
  const customers = Array.from({ length: customerCount }, (_, i) => ({ id: i + 1, name: `Customer ${i + 1}`, email: null, city: `City ${i % 40}`, signupDate: "2024-01-01" }));
  const products = Array.from({ length: productCount }, (_, i) => ({ id: i + 1, name: `Product ${i + 1}`, category: CATEGORIES[i % CATEGORIES.length], price: 5 + (i % 50) * 3 }));
  const orders: CleanTables["orders"][number][] = [];
  const orderItems: CleanTables["orderItems"][number][] = [];
  const start = Date.UTC(2025, 0, 1);
  const span = MONTHS_OF_HISTORY * 30 * 86_400_000;
  for (let id = 1; id <= orderCount; id++) {
    const roll = random();
    orders.push({
      id,
      customerId: 1 + Math.floor(random() * customerCount),
      orderDate: new Date(start + Math.floor(random() * span)).toISOString().slice(0, 10),
      status: roll < 0.86 ? "completed" : roll < 0.95 ? "cancelled" : "returned",
    });
    for (let line = 0, lines = 1 + Math.floor(random() * 4); line < lines; line++) {
      const product = products[Math.floor(random() * productCount)];
      orderItems.push({ id: orderItems.length + 1, orderId: id, productId: product.id, quantity: 1 + Math.floor(random() * 3), unitPrice: product.price });
    }
  }
  return { customers, products, orders, orderItems };
}

async function time(fn: () => Promise<unknown>): Promise<number> {
  const started = performance.now();
  await fn();
  return performance.now() - started;
}

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];

async function measure(label: string, fn: () => Promise<unknown>): Promise<string> {
  for (let i = 0; i < WARMUP_RUNS; i++) await fn();
  const samples: number[] = [];
  for (let i = 0; i < TIMED_RUNS; i++) samples.push(await time(fn));
  samples.sort((a, b) => a - b);
  const ms = (n: number) => n.toFixed(1).padStart(8);
  return `| ${label.padEnd(26)} |${ms(percentile(samples, 0.5))} |${ms(percentile(samples, 0.95))} |${ms(samples.at(-1) ?? 0)} |`;
}

const TOOL_RUNS: [string, unknown][] = [
  ["get_sales_metrics", {}],
  ["get_monthly_revenue", {}],
  ["get_revenue_by_category", {}],
  ["get_top_products", { limit: 10 }],
  ["get_top_customers", { limit: 10 }],
  ["get_customer_metrics", {}],
  ["get_inactive_customers", { limit: 10 }],
  ["explain_revenue_change", {}],
  ["forecast_revenue", { months: 3 }],
  ["find_anomalies", { days: 30 }],
  ["run_sql_query", { sql: "select p.category, sum(oi.quantity * oi.unit_price) as revenue from order_items oi join products p on p.product_id = oi.product_id group by 1 order by 2 desc" }],
];

async function main() {
  await getRawDb().insert(organization).values({ id: WORKSPACE_ID, name: "bench", slug: "bench-workspace", createdAt: new Date() }).onConflictDoNothing();

  const tables = synthesise(ORDERS);
  const load = await time(() => replaceWorkspaceData(WORKSPACE_ID, tables));
  process.stdout.write(`\nLoaded ${ORDERS.toLocaleString("en-US")} orders, ${tables.orderItems.length.toLocaleString("en-US")} line items in ${(load / 1000).toFixed(1)} s\n\n`);
  process.stdout.write("| call                       |  p50 ms |  p95 ms |  max ms |\n|----------------------------|---------|---------|---------|\n");

  await runWithWorkspace(WORKSPACE_ID, async () => {
    for (const [name, args] of TOOL_RUNS) process.stdout.write(`${await measure(name, () => runTool(name, args))}\n`);
    process.stdout.write(`${await measure("dashboard (all panels)", () => loadDashboard())}\n`);
  });

  if (!keep) await replaceWorkspaceData(WORKSPACE_ID, { customers: [], products: [], orders: [], orderItems: [] });
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());

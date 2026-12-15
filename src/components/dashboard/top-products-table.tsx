"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { formatCount, formatMoney } from "@/lib/format";
import type { ProductPerformance } from "@/modules/analytics/products";

import { Card } from "../ui/card";

type SortKey = "revenue" | "unitsSold";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "revenue", label: "Revenue" },
  { key: "unitsSold", label: "Units" },
];

export function TopProductsTable({ products }: { products: readonly ProductPerformance[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("revenue");
  const sorted = useMemo(() => [...products].sort((a, b) => b[sortKey] - a[sortKey]), [products, sortKey]);
  const max = Math.max(...sorted.map((p) => p[sortKey]), 1);

  return (
    <Card as="section">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="top-products-heading" className="text-sm font-semibold">Top products</h2>
        <div role="group" aria-label="Sort products by" className="flex rounded-lg border border-rule p-0.5 text-xs">
          {SORTS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={sortKey === s.key}
              onClick={() => setSortKey(s.key)}
              className={`rounded-md px-2.5 py-1 transition-colors ${sortKey === s.key ? "bg-accent text-paper" : "text-muted hover:text-ink"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <ol aria-labelledby="top-products-heading" className="flex flex-col">
        {sorted.map((p, index) => (
          <li key={p.productId}>
            <Link
              href={`/ask?q=${encodeURIComponent(`How is ${p.name} selling?`)}`}
              className="group block rounded-lg px-2 py-2.5 transition-colors hover:bg-accent-soft/60 focus-visible:outline-2 focus-visible:outline-accent"
              title="Ask the analyst about this product"
            >
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  <span className="mr-2 text-muted">{index + 1}</span>
                  {p.name}
                  <span className="ml-2 hidden text-xs text-muted sm:inline">{p.category}</span>
                </span>
                <span className="shrink-0 text-right">
                  {sortKey === "revenue" ? formatMoney(p.revenue) : `${formatCount(p.unitsSold)} units`}
                </span>
              </span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-accent-soft" aria-hidden>
                <span
                  className="block h-full rounded-full bg-accent transition-[width] duration-500 ease-out group-hover:brightness-110"
                  style={{ width: `${(p[sortKey] / max) * 100}%` }}
                />
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}

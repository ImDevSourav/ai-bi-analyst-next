/** Dashboard insights: plain facts computed from the data, never written by a model. */
import { getDb } from "@/server/db/client";
import { formatMoney, formatSignedPct } from "@/lib/format";

import { AnalyticsInputError, type Database } from "./common";
import { customerSummary } from "./customers";
import { explainRevenueChange } from "./diagnostics";
import { topProducts } from "./products";
import { revenueByCategory } from "./sales";

export interface Insight {
  readonly id: "revenue" | "driver" | "category" | "product" | "customers";
  readonly text: string;
}

async function revenueFacts(db: Database): Promise<Insight[]> {
  try {
    const change = await explainRevenueChange(undefined, db);
    const facts: Insight[] = [
      {
        id: "revenue",
        text:
          `Revenue in ${change.month} was ${formatMoney(change.revenue)}, ` +
          `${formatSignedPct(change.revenueChangePct)} vs ${change.previousMonth} (${formatMoney(change.previousRevenue)}).`,
      },
    ];
    const [driver] = change.drivers;
    if (driver) {
      facts.push({ id: "driver", text: `Biggest driver of that change: ${driver.factor} (${driver.detail}).` });
    }
    return facts;
  } catch (error) {
    if (error instanceof AnalyticsInputError) return []; // not enough history to compare
    throw error;
  }
}

export async function buildInsights(db: Database = getDb()): Promise<Insight[]> {
  const [revenue, categories, [best], customers] = await Promise.all([
    revenueFacts(db),
    revenueByCategory({}, db),
    topProducts(1, "revenue", {}, db),
    customerSummary(undefined, db),
  ]);

  const facts: Insight[] = [...revenue];
  const [topCategory] = categories;
  if (topCategory) {
    facts.push({
      id: "category",
      text: `${topCategory.category} is the largest category with ${topCategory.sharePct}% of all revenue.`,
    });
  }
  if (best) {
    facts.push({ id: "product", text: `Best product overall is ${best.name} with ${formatMoney(best.revenue)} revenue.` });
  }
  facts.push({
    id: "customers",
    text:
      `${customers.repeatRatePct}% of buyers are repeat customers; ${customers.inactiveCustomers} of ` +
      `${customers.totalCustomers} customers have not bought in ${customers.inactiveDaysThreshold} days.`,
  });
  return facts;
}

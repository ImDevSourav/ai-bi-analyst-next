import { Banknote, ReceiptText, ShoppingCart, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { formatCompact, formatCount, formatMoney } from "@/lib/format";
import type { DashboardData } from "@/modules/analytics/dashboard";

import { CARD_CLASS } from "../ui/card";

interface Kpi {
  label: string;
  value: string;
  note: string;
  icon: LucideIcon;
  question: string;
}

function kpisOf(data: DashboardData): Kpi[] {
  const { summary } = data;
  return [
    { label: "Revenue", value: formatCompact(summary.revenue), note: `${formatMoney(summary.revenue)} from completed orders`, icon: Banknote, question: "Why did revenue change last month?" },
    { label: "Orders", value: formatCount(summary.orders), note: `${formatCount(summary.unitsSold)} units sold`, icon: ShoppingCart, question: "Show monthly orders as a chart" },
    { label: "Average order value", value: formatMoney(summary.averageOrderValue), note: "revenue per completed order", icon: ReceiptText, question: "Show average order value as a chart" },
    {
      label: "Customers",
      value: formatCount(data.totalCustomers),
      note: `${formatCount(summary.purchasingCustomers)} bought in this period`,
      icon: Users,
      question: "Which customers have not purchased recently?",
    },
  ];
}

/** Each card opens the analyst with a relevant question already typed in. */
export function KpiStrip({ data }: { data: DashboardData }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {kpisOf(data).map(({ label, value, note, icon: Icon, question }) => (
        <li key={label}>
          <Link
            href={`/ask?q=${encodeURIComponent(question)}`}
            className={`${CARD_CLASS} group flex h-full flex-col gap-1 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
            aria-label={`${label}: ${value}. ${note}. Ask the analyst about it.`}
          >
            <span className="flex items-center justify-between text-sm text-muted">
              {label}
              <span className="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent transition-transform group-hover:scale-110">
                <Icon size={16} aria-hidden />
              </span>
            </span>
            <span className="mt-1 text-3xl font-semibold tracking-tight">{value}</span>
            <span className="text-sm text-muted">{note}</span>
            <span className="mt-2 text-xs text-accent opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">Ask the analyst about this</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

import { formatCompact, formatCount, formatMoney } from "@/lib/format";
import type { DashboardData } from "@/modules/analytics/dashboard";

interface Kpi {
  label: string;
  value: string;
  note: string;
}

function kpisOf(data: DashboardData): Kpi[] {
  const { summary } = data;
  return [
    { label: "Revenue", value: formatCompact(summary.revenue), note: `${formatMoney(summary.revenue)} from completed orders` },
    { label: "Orders", value: formatCount(summary.orders), note: `${formatCount(summary.unitsSold)} units sold` },
    { label: "Average order value", value: formatMoney(summary.averageOrderValue), note: "revenue per completed order" },
    {
      label: "Customers",
      value: formatCount(data.totalCustomers),
      note: `${formatCount(summary.purchasingCustomers)} bought in this period`,
    },
  ];
}

export function KpiStrip({ data }: { data: DashboardData }) {
  return (
    <dl className="grid grid-cols-2 gap-y-6 border-y border-rule py-6 lg:grid-cols-4">
      {kpisOf(data).map((kpi) => (
        <div key={kpi.label} className="border-rule px-0 lg:border-l lg:px-6 lg:first:border-l-0 lg:first:pl-0">
          <dt className="text-sm text-muted">{kpi.label}</dt>
          <dd className="mt-1 text-3xl font-semibold tracking-tight">{kpi.value}</dd>
          <dd className="mt-1 text-sm text-muted">{kpi.note}</dd>
        </div>
      ))}
    </dl>
  );
}

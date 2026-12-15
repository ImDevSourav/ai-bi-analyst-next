import { formatCount, formatMoney } from "@/lib/format";
import type { ProductPerformance } from "@/modules/analytics/products";

export function TopProductsTable({ products }: { products: readonly ProductPerformance[] }) {
  const max = Math.max(...products.map((p) => p.revenue), 1);
  return (
    <section aria-labelledby="top-products-heading">
      <h2 id="top-products-heading" className="mb-3 text-sm font-semibold">
        Top products by revenue
      </h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-rule text-left text-muted">
            <th scope="col" className="py-2 pr-3 font-normal">Product</th>
            <th scope="col" className="hidden py-2 pr-3 font-normal sm:table-cell">Category</th>
            <th scope="col" className="py-2 pr-3 text-right font-normal">Revenue</th>
            <th scope="col" className="py-2 text-right font-normal">Units</th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.productId} className="border-b border-rule/70">
              <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                {p.name}
                <span className="mt-1.5 block h-1 rounded-sm bg-accent-soft" aria-hidden>
                  <span className="block h-full rounded-sm bg-accent" style={{ width: `${(p.revenue / max) * 100}%` }} />
                </span>
              </th>
              <td className="hidden py-2.5 pr-3 text-muted sm:table-cell">{p.category}</td>
              <td className="py-2.5 pr-3 text-right">{formatMoney(p.revenue)}</td>
              <td className="py-2.5 text-right">{formatCount(p.unitsSold)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

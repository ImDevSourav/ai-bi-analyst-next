import { formatCount } from "@/lib/format";
import type { QualityReport } from "@/modules/ingestion/clean";
import { ENTITIES, ENTITY_LABELS } from "@/modules/ingestion/mapping";
import { describeFixes } from "@/modules/ingestion/report-labels";

export function QualityReportView({ report }: { report: QualityReport }) {
  const fixes = describeFixes(report);
  return (
    <div className="flex flex-col gap-6">
      <table className="w-full max-w-xl text-left text-sm">
        <caption className="sr-only">Rows read and rows kept for each file</caption>
        <thead>
          <tr className="border-b border-rule text-muted">
            <th scope="col" className="py-2 pr-4 font-normal">File</th>
            <th scope="col" className="py-2 pr-4 text-right font-normal">Rows read</th>
            <th scope="col" className="py-2 text-right font-normal">Rows kept</th>
          </tr>
        </thead>
        <tbody>
          {ENTITIES.map((entity) => (
            <tr key={entity} className="border-b border-rule/60">
              <th scope="row" className="py-2 pr-4 text-left font-normal">{ENTITY_LABELS[entity]}</th>
              <td className="py-2 pr-4 text-right">{formatCount(report.rowsIn[entity] ?? 0)}</td>
              <td className="py-2 text-right">{formatCount(report.rowsOut[entity] ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section aria-labelledby="fixes-heading">
        <h3 id="fixes-heading" className="mb-2 text-sm font-semibold">What we fixed or left out</h3>
        {fixes.length === 0 ? (
          <p className="text-muted">Nothing needed fixing. Every row was usable.</p>
        ) : (
          <ul className="max-w-2xl divide-y divide-rule border-y border-rule text-sm">
            {fixes.map((fix) => (
              <li key={fix.key} className="flex gap-4 py-2">
                <span className="w-12 shrink-0 text-right font-semibold">{formatCount(fix.count)}</span>
                <span>{fix.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

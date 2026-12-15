import { ShieldCheck, TriangleAlert } from "lucide-react";

import type { ResponseMeta } from "@/modules/agent/ui-types";

const MAX_TABLE_ROWS = 10;

const isRecordArray = (value: unknown): value is Record<string, unknown>[] =>
  Array.isArray(value) && value.length > 0 && value.every((v) => v !== null && typeof v === "object" && !Array.isArray(v));

const cell = (value: unknown): string =>
  value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);

function DataTable({ rows }: { rows: Record<string, unknown>[] }) {
  const columns = Object.keys(rows[0]).filter((key) => typeof rows[0][key] !== "object");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-rule text-muted">
            {columns.map((c) => (
              <th key={c} scope="col" className="py-1.5 pr-4 font-normal whitespace-nowrap">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, MAX_TABLE_ROWS).map((row, i) => (
            <tr key={i} className="border-b border-rule/60">
              {columns.map((c) => (
                <td key={c} className="py-1.5 pr-4 whitespace-nowrap">{cell(row[c])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > MAX_TABLE_ROWS && (
        <p className="pt-2 text-sm text-muted">Showing {MAX_TABLE_ROWS} of {rows.length} rows.</p>
      )}
    </div>
  );
}

function modeLine(meta: ResponseMeta): string {
  if (meta.mode === "rejected") return "Refused: this assistant only reads data.";
  if (!meta.supported) return "No data was needed, so nothing was looked up.";
  if (meta.mode === "llm") return `Written by ${meta.model ?? "the model"} from the tool results below.`;
  return "Built directly from the tool results below, without a model.";
}

/** Tool results shaped like `{ rows: [...] }` (SQL queries) show as a table too. */
function tableRows(data: unknown): Record<string, unknown>[] | null {
  if (isRecordArray(data)) return data;
  const rows = data !== null && typeof data === "object" ? (data as { rows?: unknown }).rows : undefined;
  return isRecordArray(rows) ? rows : null;
}

export function Provenance({ meta }: { meta: ResponseMeta }) {
  const replaced = meta.notes.some((n) => n.includes("unverified"));
  return (
    <details className="group max-w-[68ch] text-sm">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-muted hover:text-ink">
        {replaced ? (
          <TriangleAlert size={15} className="text-loss" aria-hidden />
        ) : (
          <ShieldCheck size={15} className="text-verified" aria-hidden />
        )}
        <span className="underline underline-offset-4">How I got this</span>
      </summary>

      <div className="mt-3 flex flex-col gap-3 border-l-2 border-rule pl-4">
        <p>{modeLine(meta)}</p>
        {meta.notes.map((note) => (
          <p key={note} className="text-muted">{note}</p>
        ))}
        {meta.toolsUsed.length > 0 && (
          <ul className="flex flex-col gap-1">
            {meta.toolsUsed.map((t, i) => (
              <li key={i}>
                <code className="rounded bg-accent-soft px-1.5 py-0.5 text-[0.8rem]">
                  {t.name}({JSON.stringify(t.args)})
                </code>
              </li>
            ))}
          </ul>
        )}
        {tableRows(meta.data) ? (
          <DataTable rows={tableRows(meta.data) ?? []} />
        ) : meta.data ? (
          <pre className="max-h-64 overflow-auto rounded bg-surface p-3 text-xs">{JSON.stringify(meta.data, null, 2)}</pre>
        ) : null}
      </div>
    </details>
  );
}

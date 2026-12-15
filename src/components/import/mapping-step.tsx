"use client";

import { FIELDS, ENTITIES, ENTITY_LABELS, type Entity, type ImportMapping } from "@/modules/ingestion/mapping";

export interface FilePreview {
  entity: Entity;
  label: string;
  filename: string;
  rowCount: number;
  headers: string[];
  sample: string[][];
}

interface Props {
  previews: FilePreview[];
  mapping: ImportMapping;
  onChange: (entity: Entity, field: string, column: string | null) => void;
}

export function MappingStep({ previews, mapping, onChange }: Props) {
  return (
    <div className="flex flex-col gap-10">
      {ENTITIES.map((entity) => {
        const preview = previews.find((p) => p.entity === entity);
        if (!preview) return null;
        return (
          <fieldset key={entity} className="flex flex-col gap-4">
            <legend className="mb-1 text-lg font-semibold">
              {ENTITY_LABELS[entity]}
              <span className="ml-2 text-sm font-normal text-muted">
                {preview.filename}, {preview.rowCount.toLocaleString("en-US")} rows
              </span>
            </legend>

            <div className="grid max-w-2xl gap-x-6 gap-y-3 sm:grid-cols-2">
              {FIELDS[entity].map((field) => {
                const id = `${entity}-${field.key}`;
                return (
                  <div key={field.key} className="flex flex-col gap-1">
                    <label htmlFor={id} className="text-sm">
                      {field.label}
                      <span className="text-muted">{field.required ? " (required)" : " (optional)"}</span>
                    </label>
                    <select
                      id={id}
                      value={mapping[entity][field.key] ?? ""}
                      onChange={(e) => onChange(entity, field.key, e.target.value || null)}
                      className="rounded border border-rule bg-surface px-2.5 py-1.5"
                    >
                      <option value="">{field.required ? "Choose a column" : "Not in my file"}</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            <div className="overflow-x-auto">
              <table className="text-left text-sm">
                <caption className="pb-1 text-left text-muted">First rows of your file</caption>
                <thead>
                  <tr className="border-b border-rule text-muted">
                    {preview.headers.map((h) => (
                      <th key={h} scope="col" className="py-1.5 pr-5 font-normal whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.sample.map((row, i) => (
                    <tr key={i} className="border-b border-rule/50">
                      {row.map((cell, j) => (
                        <td key={j} className="py-1.5 pr-5 whitespace-nowrap">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

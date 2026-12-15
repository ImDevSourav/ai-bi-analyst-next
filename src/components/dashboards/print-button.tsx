"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="no-print rounded border border-rule px-3.5 py-1.5 text-sm font-semibold hover:bg-accent-soft">
      Print or save as PDF
    </button>
  );
}

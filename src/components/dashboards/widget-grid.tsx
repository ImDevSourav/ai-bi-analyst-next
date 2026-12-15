import { AnalyticsInputError, type ChartSpec } from "@/modules/analytics";
import { renderWidget } from "@/modules/dashboards/widgets";
import type { StoredWidget } from "@/modules/dashboards/store";
import { runWithWorkspace } from "@/server/db/client";

import { ChartView } from "../charts/chart-view";

type Rendered = { widget: StoredWidget; spec: ChartSpec } | { widget: StoredWidget; error: string };

async function renderAll(workspaceId: string, widgets: readonly StoredWidget[]): Promise<Rendered[]> {
  return runWithWorkspace(workspaceId, () =>
    Promise.all(
      widgets.map(async (widget): Promise<Rendered> => {
        try {
          return { widget, spec: await renderWidget(widget) };
        } catch (error) {
          if (error instanceof AnalyticsInputError) return { widget, error: error.message };
          throw error;
        }
      }),
    ),
  );
}

interface WidgetGridProps {
  readonly workspaceId: string;
  readonly widgets: readonly StoredWidget[];
  readonly csvHref: (widgetId: string) => string;
  /** Renders a per-widget control such as Remove. Omitted on public pages. */
  readonly actions?: (widgetId: string) => React.ReactNode;
}

export async function WidgetGrid({ workspaceId, widgets, csvHref, actions }: WidgetGridProps) {
  if (widgets.length === 0) {
    return <p className="text-muted">No charts yet. Ask the analyst for a chart and pin it here.</p>;
  }
  const rendered = await renderAll(workspaceId, widgets);
  return (
    <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">
      {rendered.map((item) => (
        <figure key={item.widget.id} className="m-0 break-inside-avoid">
          {"spec" in item ? (
            <>
              <ChartView spec={item.spec} height={260} />
              <div className="no-print mt-3 flex gap-4 text-sm">
                <a href={csvHref(item.widget.id)} download className="underline underline-offset-4">Download CSV</a>
                {actions?.(item.widget.id)}
              </div>
            </>
          ) : (
            <p className="text-muted">This chart cannot be drawn yet: {item.error}</p>
          )}
        </figure>
      ))}
    </div>
  );
}

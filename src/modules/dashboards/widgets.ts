import { z } from "zod";

import { CHART_METRICS, CHART_TYPES, buildChart, type ChartSpec } from "@/modules/analytics";

export const MAX_WIDGET_LIMIT = 20;
export const MAX_WIDGETS_PER_DASHBOARD = 12;

/** What is saved: how to build a chart, not its data. */
export const widgetDefinitionSchema = z.object({
  metric: z.enum(CHART_METRICS),
  chartType: z.enum(CHART_TYPES),
  limit: z.number().int().min(1).max(MAX_WIDGET_LIMIT).default(5),
});
export type WidgetDefinition = z.infer<typeof widgetDefinitionSchema>;

/** Runs the definition against the current workspace's data. */
export function renderWidget(definition: WidgetDefinition): Promise<ChartSpec> {
  return buildChart(definition.metric, definition.chartType, definition.limit);
}

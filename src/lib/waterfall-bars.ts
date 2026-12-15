export interface WaterfallInput {
  readonly label: string;
  readonly value: number;
  readonly kind: "total" | "change";
}

export interface WaterfallBar {
  readonly label: string;
  /** Invisible spacer that lifts a floating bar to where the change starts. */
  readonly base: number;
  readonly size: number;
  readonly tone: "total" | "gain" | "loss";
  readonly value: number;
}

/** Turn a revenue bridge into stacked bars: a hidden base plus the visible bar. */
export function toWaterfallBars(steps: readonly WaterfallInput[]): WaterfallBar[] {
  let running = 0;
  return steps.map((step) => {
    if (step.kind === "total") {
      running = step.value;
      return { label: step.label, base: 0, size: step.value, tone: "total", value: step.value };
    }
    const from = running;
    running += step.value;
    return {
      label: step.label,
      base: Math.min(from, running),
      size: Math.abs(step.value),
      tone: step.value >= 0 ? "gain" : "loss",
      value: step.value,
    };
  });
}

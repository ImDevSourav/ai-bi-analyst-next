import type { UIMessage } from "ai";

import type { ChartSpec } from "@/modules/analytics";

import type { AgentEvent, AnalystResponse } from "./analyst";

/** Everything about an answer except the text and chart, which stream as their own parts. */
export type ResponseMeta = Omit<AnalystResponse, "question" | "answer" | "chart">;

export type StatusPart = AgentEvent | { type: "thinking" };

/** Message shape shared by the streaming route and the chat UI. */
export type AnalystUIMessage = UIMessage<
  unknown,
  { status: StatusPart; chart: ChartSpec; meta: ResponseMeta }
>;

"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import type { ChartSpec } from "@/modules/analytics/charts";
import type { AnalystUIMessage, StatusPart } from "@/modules/agent/ui-types";

import { ChartView } from "../charts/chart-view";
import { PinChart, type PinTarget } from "../dashboards/pin-chart";
import { Provenance } from "./provenance";
import { VerifiedText } from "./verified-text";

const EXAMPLES = [
  "What were the top 5 products by revenue?",
  "Why did revenue decline last month?",
  "Show monthly revenue as a chart",
  "Which customers have not purchased recently?",
  "Which category generated the most revenue?",
  "Who won the cricket match?",
];

const MAX_QUESTION_LENGTH = 500;

function describeActivity(status: StatusPart | null): string {
  switch (status?.type) {
    case "tool-start":
      return `Running ${status.name.replaceAll("_", " ")}`;
    case "tool-result":
      return "Checking the numbers";
    case "fallback":
      return "The model is unavailable. Switching to built-in analysis";
    default:
      return "Reading your question";
  }
}

function AssistantMessage({ message, pinTargets }: { message: AnalystUIMessage; pinTargets: readonly PinTarget[] | null }) {
  const text = message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
  const chart = message.parts.find((p) => p.type === "data-chart")?.data as ChartSpec | undefined;
  const meta = message.parts.find((p) => p.type === "data-meta")?.data;

  return (
    <div className="flex flex-col gap-4">
      {text && <VerifiedText text={text} sources={meta ? [meta.data] : []} />}
      {chart && (
        <div className="max-w-2xl border-y border-rule py-4">
          <ChartView spec={chart} height={260} />
          {pinTargets && (
            <div className="mt-4">
              <PinChart spec={chart} dashboards={pinTargets} />
            </div>
          )}
        </div>
      )}
      {meta && <Provenance meta={meta} />}
    </div>
  );
}

/** `pinTargets` is null when the user may not edit dashboards, which hides the pin control. */
export function Chat({ pinTargets = null, initialQuestion = "" }: { pinTargets?: readonly PinTarget[] | null; initialQuestion?: string }) {
  const [input, setInput] = useState(initialQuestion);
  const [activity, setActivity] = useState<StatusPart | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, stop, error, clearError } = useChat<AnalystUIMessage>({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onData: (part) => {
      if (part.type === "data-status") setActivity(part.data);
    },
    onFinish: () => setActivity(null),
  });

  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, activity]);

  function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    clearError();
    setInput("");
    void sendMessage({ text });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    ask(input);
  }

  return (
    <div className="flex min-h-[calc(100vh-5rem)] flex-col">
      <div className="flex flex-1 flex-col gap-8 pb-6">
        {messages.length === 0 ? (
          <section aria-labelledby="ask-heading" className="max-w-2xl">
            <h1 id="ask-heading" className="text-4xl leading-[1.08] font-semibold tracking-tight md:text-5xl">
              Ask about sales, customers or products
            </h1>
            <p className="mt-3 text-lg text-muted">
              Every figure in an answer is checked against the data. Matching figures are underlined.
            </p>
            <ul className="mt-8 divide-y divide-rule border-y border-rule">
              {EXAMPLES.map((example) => (
                <li key={example}>
                  <button
                    type="button"
                    onClick={() => ask(example)}
                    className="w-full py-3 text-left hover:text-accent"
                  >
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <ol className="flex flex-col gap-8" aria-live="polite">
            {messages.map((message) => (
              <li key={message.id}>
                {message.role === "user" ? (
                  <p className="max-w-[68ch] text-xl font-semibold tracking-tight">
                    {message.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                  </p>
                ) : (
                  <AssistantMessage message={message} pinTargets={pinTargets} />
                )}
              </li>
            ))}
            {busy && (
              <li className="text-sm text-muted" role="status">
                {describeActivity(activity)}…
              </li>
            )}
          </ol>
        )}
        {error && (
          <p role="alert" className="max-w-[68ch] text-loss">
            That request failed. Check your connection and try again.
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={onSubmit} className="sticky bottom-0 -mx-1 bg-paper px-1 pt-3 pb-4">
        <div className="flex max-w-3xl items-center gap-2 rounded border border-rule bg-surface py-1.5 pr-1.5 pl-4 focus-within:border-accent">
          <label htmlFor="question" className="sr-only">Your question</label>
          <input
            id="question"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={MAX_QUESTION_LENGTH}
            placeholder="Ask about sales, customers or products"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-1.5 outline-none placeholder:text-muted"
          />
          {busy ? (
            <button type="button" onClick={() => void stop()} aria-label="Stop" className="rounded bg-ink p-2 text-paper">
              <Square size={16} aria-hidden />
            </button>
          ) : (
            <button
              type="submit"
              disabled={input.trim().length < 3}
              aria-label="Send question"
              className="rounded bg-accent p-2 text-paper disabled:opacity-40"
            >
              <ArrowUp size={16} aria-hidden />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

import { createUIMessageStreamResponse } from "ai";

import { QuestionError } from "@/modules/agent/analyst";
import { parseChat } from "@/modules/agent/request";
import { createAnalystStream } from "@/modules/agent/stream";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "request body must be JSON" }, { status: 400 });
  }

  try {
    const { question, history } = parseChat(body);
    return createUIMessageStreamResponse({ stream: createAnalystStream(question, history) });
  } catch (error) {
    if (error instanceof QuestionError) return Response.json({ error: error.message }, { status: 422 });
    console.error("chat request failed", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}

import { createUIMessageStreamResponse } from "ai";

import { QuestionError } from "@/modules/agent/analyst";
import { parseChat } from "@/modules/agent/request";
import { createAnalystStream } from "@/modules/agent/stream";
import { recordAudit } from "@/server/audit";
import { guardRequest } from "@/server/auth/api-guard";
import { runWithWorkspace } from "@/server/db/client";

const QUESTIONS_PER_MINUTE = 20;
const AUDITED_QUESTION_LENGTH = 200;

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardRequest(request, "ask", QUESTIONS_PER_MINUTE);
  if ("response" in guarded) return guarded.response;
  const { context } = guarded;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "request body must be JSON" }, { status: 400 });
  }

  try {
    const { question, history } = parseChat(body);
    void recordAudit({
      workspaceId: context.workspaceId,
      actor: context.actor,
      action: "question.asked",
      metadata: { via: "chat", question: question.slice(0, AUDITED_QUESTION_LENGTH) },
    });
    // The stream runs inside the workspace scope, so every query it makes is tenant-isolated.
    const stream = await runWithWorkspace(context.workspaceId, async () => createAnalystStream(question, history));
    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    if (error instanceof QuestionError) return Response.json({ error: error.message }, { status: 422 });
    console.error("chat request failed", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}

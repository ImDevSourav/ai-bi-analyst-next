import { z } from "zod";

import { QuestionError, ask } from "@/modules/agent/analyst";
import { recordAudit } from "@/server/audit";
import { guardRequest } from "@/server/auth/api-guard";
import { runWithWorkspace } from "@/server/db/client";

const QUESTIONS_PER_MINUTE = 20;
const AUDITED_QUESTION_LENGTH = 200;

const bodySchema = z.object({
  question: z.string(),
  /** `false` forces deterministic rule-based answers (used by evals and the API). */
  use_llm: z.boolean().default(true),
});

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardRequest(request, "ask", QUESTIONS_PER_MINUTE);
  if ("response" in guarded) return guarded.response;
  const { context } = guarded;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "body must be { question: string }" }, { status: 400 });

  try {
    void recordAudit({
      workspaceId: context.workspaceId,
      actor: context.actor,
      action: "question.asked",
      metadata: { via: "api", question: parsed.data.question.slice(0, AUDITED_QUESTION_LENGTH) },
    });
    const response = await runWithWorkspace(context.workspaceId, () =>
      ask(parsed.data.question, parsed.data.use_llm ? {} : { runner: null }),
    );
    return Response.json(response);
  } catch (error) {
    if (error instanceof QuestionError) return Response.json({ error: error.message }, { status: 422 });
    console.error("ask request failed", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}

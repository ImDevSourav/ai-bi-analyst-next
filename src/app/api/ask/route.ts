import { z } from "zod";

import { QuestionError, ask } from "@/modules/agent/analyst";

const bodySchema = z.object({
  question: z.string(),
  /** `false` forces deterministic rule-based answers (used by evals and the API). */
  use_llm: z.boolean().default(true),
});

export async function POST(request: Request): Promise<Response> {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "body must be { question: string }" }, { status: 400 });

  try {
    const response = await ask(parsed.data.question, parsed.data.use_llm ? {} : { runner: null });
    return Response.json(response);
  } catch (error) {
    if (error instanceof QuestionError) return Response.json({ error: error.message }, { status: 422 });
    console.error("ask request failed", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}

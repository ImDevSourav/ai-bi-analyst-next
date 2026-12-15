import { NextResponse, connection } from "next/server";

import { getModelRunner } from "@/modules/agent/llm";
import { isDatabaseReachable, isRowLevelSecurityEnforced } from "@/server/db/client";
import { getEnv } from "@/server/env";

export async function GET() {
  await connection(); // health must be computed per request, never prerendered at build time
  const database = await isDatabaseReachable();
  const rowLevelSecurity = database ? await isRowLevelSecurityEnforced() : false;
  const runner = getModelRunner();
  const env = getEnv();
  return NextResponse.json(
    {
      status: database ? "ok" : "degraded",
      database,
      rowLevelSecurity,
      llm: {
        enabled: runner !== null,
        provider: runner ? env.LLM_PROVIDER : null,
        model: runner?.modelIds[0] ?? null,
        fallbackModels: runner?.modelIds.slice(1) ?? [],
      },
    },
    { status: database ? 200 : 503 },
  );
}

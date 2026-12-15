import { NextResponse } from "next/server";

import { isDatabaseReachable } from "@/server/db/client";

export async function GET() {
  const database = await isDatabaseReachable();
  return NextResponse.json(
    { status: database ? "ok" : "degraded", database },
    { status: database ? 200 : 503 },
  );
}

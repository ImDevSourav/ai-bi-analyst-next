import { handleMcpRequest } from "@/modules/mcp/server";
import { guardRequest } from "@/server/auth/api-guard";
import { forbidden } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

const REQUESTS_PER_MINUTE = 60;

const methodNotAllowed = (): Response =>
  Response.json({ error: "this MCP endpoint is stateless: use POST" }, { status: 405, headers: { allow: "POST" } });

/** MCP over streamable HTTP. Authenticate with `Authorization: Bearer <API key>`. */
export async function POST(request: Request): Promise<Response> {
  const guarded = await guardRequest(request, "mcp", REQUESTS_PER_MINUTE);
  if ("response" in guarded) return guarded.response;
  const { context } = guarded;
  if (!can(context.role, "data:read")) return forbidden();
  return handleMcpRequest(request, { workspaceId: context.workspaceId, actor: context.actor });
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;

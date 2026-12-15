/**
 * Model Context Protocol server: the same typed, read-only tools the in-app analyst uses, offered to
 * any MCP client (Claude Desktop, Cursor, an agent framework). Stateless: every request builds a
 * server bound to one workspace, so nothing about a caller survives between requests.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

import { TOOLS, ToolError, type RegisteredTool } from "@/modules/agent/tools";
import { recordAudit } from "@/server/audit";
import type { Actor } from "@/server/auth/context";
import { runWithWorkspace } from "@/server/db/client";

export const MCP_SERVER_INFO = { name: "ai-bi-analyst", version: "1.0.0" } as const;

export interface McpCaller {
  readonly workspaceId: string;
  readonly actor: Actor;
}

const textResult = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const errorResult = (message: string) => ({ isError: true, content: [{ type: "text" as const, text: message }] });

/** Tool inputs are Zod objects; MCP wants their shape. Anything else would be a registry bug. */
function shapeOf(tool: RegisteredTool): z.ZodRawShape {
  if (!(tool.inputSchema instanceof z.ZodObject)) throw new Error(`tool ${tool.name} must take an object`);
  return tool.inputSchema.shape;
}

export function createAnalystMcpServer(caller: McpCaller): McpServer {
  const server = new McpServer(MCP_SERVER_INFO);
  for (const tool of TOOLS) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: shapeOf(tool), annotations: { readOnlyHint: true, openWorldHint: false } },
      async (args: unknown) => {
        await recordAudit({ workspaceId: caller.workspaceId, actor: caller.actor, action: "mcp.tool_called", target: tool.name });
        try {
          const result = await runWithWorkspace(caller.workspaceId, () => tool.execute(args));
          return textResult(result.data);
        } catch (error) {
          if (error instanceof ToolError) return errorResult(error.message);
          console.error("mcp tool failed", tool.name, error instanceof Error ? error.message : error);
          return errorResult("The tool failed. Try again later.");
        }
      },
    );
  }
  return server;
}

/** Handles one MCP HTTP request for an already-authenticated caller. */
export async function handleMcpRequest(request: Request, caller: McpCaller): Promise<Response> {
  const server = createAnalystMcpServer(caller);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

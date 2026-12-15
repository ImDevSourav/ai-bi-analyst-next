import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { getRawDb } from "@/server/db/client";
import { member } from "@/server/db/schema";

import { verifyApiKey } from "./api-keys";
import { getAuth } from "./auth";
import { can, parseRole, type Permission, type Role } from "./permissions";

export type Actor =
  | { readonly type: "user"; readonly userId: string; readonly name: string }
  | { readonly type: "api-key"; readonly keyId: string };

/** Who is calling and which workspace they are acting in. */
export interface RequestContext {
  readonly actor: Actor;
  readonly workspaceId: string;
  readonly role: Role;
}

const BEARER_PREFIX = "Bearer ";

async function roleIn(workspaceId: string, userId: string): Promise<Role | null> {
  const [row] = await getRawDb()
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, workspaceId), eq(member.userId, userId)));
  return row ? parseRole(row.role) : null;
}

/** The signed-in user's active workspace, from the session cookie. */
export async function contextFromSession(requestHeaders: Headers): Promise<RequestContext | null> {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  const workspaceId = session?.session.activeOrganizationId;
  if (!session || !workspaceId) return null;
  const role = await roleIn(workspaceId, session.user.id);
  if (!role) return null; // removed from the workspace since the session was opened
  return { actor: { type: "user", userId: session.user.id, name: session.user.name }, workspaceId, role };
}

/** API keys act as read-only members of the workspace that issued them. */
export async function contextFromApiKey(requestHeaders: Headers): Promise<RequestContext | null> {
  const authorization = requestHeaders.get("authorization");
  if (!authorization?.startsWith(BEARER_PREFIX)) return null;
  const verified = await verifyApiKey(authorization.slice(BEARER_PREFIX.length).trim());
  if (!verified) return null;
  return { actor: { type: "api-key", keyId: verified.keyId }, workspaceId: verified.workspaceId, role: "member" };
}

/** API routes: a bearer key if one is sent, otherwise the session cookie. */
export async function authenticateRequest(request: Request): Promise<RequestContext | null> {
  if (request.headers.has("authorization")) return contextFromApiKey(request.headers);
  return contextFromSession(request.headers);
}

/** The signed-in context for the current page render, or null. Cached per request. */
export const getPageContext = cache(async (): Promise<RequestContext | null> => contextFromSession(await headers()));

/** Pages: redirect to sign-in when signed out, and home when the role lacks `permission`. */
export async function requirePageContext(permission?: Permission): Promise<RequestContext> {
  const context = await getPageContext();
  if (!context) redirect("/sign-in");
  if (permission && !can(context.role, permission)) redirect("/");
  return context;
}

export const unauthorized = (): Response => Response.json({ error: "authentication required" }, { status: 401 });
export const forbidden = (): Response => Response.json({ error: "not allowed" }, { status: 403 });

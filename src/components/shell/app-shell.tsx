import { headers } from "next/headers";
import { Suspense, type ReactNode } from "react";

import { getAuth } from "@/server/auth/auth";
import { getPageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

import { Sidebar, type SidebarProps } from "./sidebar";

async function loadSidebarProps(): Promise<SidebarProps | null> {
  const context = await getPageContext();
  if (!context) return null;
  const workspaces = await getAuth().api.listOrganizations({ headers: await headers() });
  const current = workspaces.find((w) => w.id === context.workspaceId);
  return {
    userName: context.actor.type === "user" ? context.actor.name : "API key",
    workspaceId: context.workspaceId,
    workspaceName: current?.name ?? "Workspace",
    workspaces: workspaces.map((w) => ({ id: w.id, name: w.name })),
    canManage: can(context.role, "members:manage"),
  };
}

async function SidebarLoader() {
  const props = await loadSidebarProps();
  return props ? <Sidebar {...props} /> : <Sidebar signedOut />;
}

/** Same footprint as the sidebar, without reading the pathname (which a dynamic route cannot do while prerendering). */
function SidebarPlaceholder() {
  return <aside aria-hidden className="shrink-0 border-b border-rule md:h-screen md:w-64 md:border-r md:border-b-0" />;
}

/** Sidebar plus content. The sidebar streams in (it reads the session); the page never waits on it. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px] flex-col md:flex-row">
      <Suspense fallback={<SidebarPlaceholder />}>
        <SidebarLoader />
      </Suspense>
      <main className="min-w-0 flex-1 px-5 py-8 md:px-10 md:py-10">{children}</main>
    </div>
  );
}

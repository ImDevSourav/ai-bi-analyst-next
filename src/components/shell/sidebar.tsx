"use client";

import { BarChart3, LayoutDashboard, MessagesSquare, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { authClient } from "@/server/auth/auth-client";

import { ModeBadge } from "../mode-badge";
import { ThemeToggle } from "../theme-toggle";

export type SidebarProps =
  | { signedOut: true }
  | {
      signedOut?: false;
      userName: string;
      workspaceId: string;
      workspaceName: string;
      workspaces: { id: string; name: string }[];
      canManage: boolean;
    };

const NAV = [
  { href: "/", label: "Dashboard", icon: BarChart3 },
  { href: "/ask", label: "Ask the analyst", icon: MessagesSquare },
  { href: "/dashboards", label: "Dashboards", icon: LayoutDashboard },
] as const;

export function Sidebar(props: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const signedIn = !props.signedOut;
  const items = [...NAV, ...(signedIn && props.canManage ? [{ href: "/settings", label: "Settings", icon: Settings }] : [])];

  async function switchWorkspace(organizationId: string) {
    await authClient.organization.setActive({ organizationId });
    router.refresh();
  }

  async function signOut() {
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <aside className="flex shrink-0 flex-col gap-6 border-b border-rule px-5 py-5 md:sticky md:top-0 md:h-screen md:w-64 md:border-r md:border-b-0 md:px-6 md:py-8">
      <Link href="/" className="text-lg font-semibold tracking-tight">
        Business Analyst
      </Link>

      {signedIn && (
        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor="workspace" className="text-muted">
            Workspace
          </label>
          {props.workspaces.length > 1 ? (
            <select
              id="workspace"
              value={props.workspaceId}
              onChange={(e) => void switchWorkspace(e.target.value)}
              className="rounded border border-rule bg-surface px-2 py-1.5"
            >
              {props.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          ) : (
            <p id="workspace" className="font-semibold">
              {props.workspaceName}
            </p>
          )}
        </div>
      )}

      <nav aria-label="Main" className="flex gap-1 md:flex-col">
        {items.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded px-2.5 py-2 text-sm ${
                active ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:text-ink"
              }`}
            >
              <Icon size={16} aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-col gap-1 md:mt-auto">
        <ModeBadge />
        <ThemeToggle />
        {signedIn && (
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-rule pt-3 text-sm">
            <span className="truncate font-semibold">{props.userName}</span>
            <button type="button" onClick={() => void signOut()} className="text-muted underline underline-offset-4 hover:text-ink">
              Sign out
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

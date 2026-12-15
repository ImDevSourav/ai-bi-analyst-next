"use client";

import { BarChart3, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ModeBadge } from "./mode-badge";
import { ThemeToggle } from "./theme-toggle";

const NAV = [
  { href: "/", label: "Dashboard", icon: BarChart3 },
  { href: "/ask", label: "Ask the analyst", icon: MessagesSquare },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex shrink-0 flex-col gap-6 border-b border-rule px-5 py-5 md:sticky md:top-0 md:h-screen md:w-64 md:border-r md:border-b-0 md:px-6 md:py-8">
      <Link href="/" className="text-lg font-semibold tracking-tight">
        Business Analyst
      </Link>
      <nav aria-label="Main" className="flex gap-1 md:flex-col">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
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
      </div>
    </aside>
  );
}

import { BellRing, Database, KeyRound, ScrollText, Users, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CARD_CLASS } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

const SECTIONS: { href: string; title: string; icon: LucideIcon; what: string; example: string }[] = [
  { href: "/settings/data", title: "Data", icon: Database, what: "Bring your own customers, products and orders, or load the sample store.", example: "Upload CSV or Excel files, map columns, see a data-quality report." },
  { href: "/settings/members", title: "Members", icon: Users, what: "Invite teammates and choose what each can do.", example: "Owners and admins manage the workspace; members can only read." },
  { href: "/settings/api-keys", title: "API keys", icon: KeyRound, what: "Let scripts, apps or AI tools (MCP) read this workspace's analysis.", example: "Create a key, send it as a Bearer token to /api/v1/ask or /api/mcp." },
  { href: "/settings/alerts", title: "Alerts", icon: BellRing, what: "A weekly digest by email or Slack, and a list of unusual sales days.", example: "Get told on Monday that last Wednesday's revenue was far below normal." },
  { href: "/settings/audit", title: "Audit log", icon: ScrollText, what: "A record of who did what: imports, keys, shares, questions asked.", example: "Useful to answer \"who shared this dashboard?\"" },
];

export default function SettingsIndex() {
  return (
    <section aria-labelledby="settings-overview" className="flex flex-col gap-6">
      <div>
        <h2 id="settings-overview" className="text-xl font-semibold">What would you like to set up?</h2>
        <p className="mt-1 max-w-2xl text-muted">Only owners and admins can change these.</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {SECTIONS.map(({ href, title, icon: Icon, what, example }) => (
          <li key={href}>
            <Link href={href} className={`${CARD_CLASS} group flex h-full flex-col gap-2 hover:-translate-y-0.5`}>
              <span className="flex items-center gap-3 font-semibold">
                <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent transition-transform group-hover:scale-110"><Icon size={18} aria-hidden /></span>
                {title}
              </span>
              <span>{what}</span>
              <span className="text-sm text-muted">{example}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

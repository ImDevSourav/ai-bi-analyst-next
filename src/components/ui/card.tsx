import type { ReactNode } from "react";

/** The one surface used for dashboard panels: a bordered card that lifts slightly on hover. */
export const CARD_CLASS =
  "rounded-xl border border-rule bg-surface p-5 shadow-sm transition-[box-shadow,border-color,transform] duration-200 hover:border-accent/40 hover:shadow-md";

export function Card({ children, className = "", as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" }) {
  return <Tag className={`${CARD_CLASS} ${className}`}>{children}</Tag>;
}

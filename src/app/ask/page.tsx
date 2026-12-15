import type { Metadata } from "next";

import { Chat } from "@/components/chat/chat";

export const metadata: Metadata = { title: "Ask the analyst" };

export default function AskPage() {
  return <Chat />;
}

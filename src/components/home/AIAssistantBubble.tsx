// src/components/home/AIAssistantBubble.tsx
import Link from 'next/link';
import { MessageSquare } from "lucide-react";

/** Floating shortcut to the messages page — a real route, not a demo stub. */
export default function AIAssistantBubble() {
  return (
    <Link
      href="/chat"
      aria-label="Open messages"
      className="fixed bottom-6 right-6 z-50 flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-primary-foreground shadow-[0_12px_30px_-10px_hsl(var(--primary)/0.65)] transition-transform hover:scale-[1.04]"
    >
      <MessageSquare className="h-5 w-5" />
      <span className="text-sm font-semibold">Messages</span>
    </Link>
  );
}

"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n-client";
import { markMessage } from "@/lib/site/actions";

export function ReadToggle({ id, read }: { id: string; read: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending}
      onClick={() => start(async () => { const r = await markMessage(id, !read); if (r.ok) router.refresh(); })}
      className="min-h-9 rounded-[10px] border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
      {t(read ? "admin.messages.markUnread" : "admin.messages.markRead")}
    </button>
  );
}

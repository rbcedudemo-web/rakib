"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { aiMarkNow } from "@/lib/marking/actions";
import { Button } from "@/components/ui";

/** "AI দিয়ে দেখাও": AI reads the photos and gives marks by the question's marking form. */
export function AiMarkButton({ answerIds, label }: { answerIds: string[]; label?: "one" | "all" }) {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(String(n)) : String(n));
  const [pending, start] = useTransition();
  const [done, setDone] = useState(0);
  const [message, setMessage] = useState<{ tone: "ok" | "warn" | "err"; text: string } | null>(null);

  const run = () =>
    start(async () => {
      setMessage(null);
      setDone(0);
      let marked = 0;
      let unreadable = 0;
      let lastError: MessageKey | null = null;
      for (const id of answerIds) {
        const r = await aiMarkNow(id);
        if (!r.ok) {
          lastError = r.error;
          if (r.error === "aimark.error.noKey") break;
        } else if (r.readable) marked++;
        else unreadable++;
        setDone((d) => d + 1);
      }
      if (lastError && marked + unreadable === 0) setMessage({ tone: "err", text: t(lastError) });
      else if (unreadable > 0) setMessage({ tone: "warn", text: t("aimark.unreadable", { n: num(unreadable) }) });
      else setMessage({ tone: "ok", text: t("aimark.done", { n: num(marked) }) });
      router.refresh();
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" onClick={run} disabled={pending || answerIds.length === 0}>
        {pending
          ? t("aimark.working", { done: num(done), total: num(answerIds.length) })
          : label === "all" ? t("aimark.all", { n: num(answerIds.length) }) : t("aimark.one")}
      </Button>
      {message && (
        <span role="status" className={message.tone === "ok" ? "text-sm text-primary-700" : message.tone === "warn" ? "text-sm text-[#7a5300]" : "text-sm text-accent-700"}>
          {message.text}
        </span>
      )}
    </div>
  );
}

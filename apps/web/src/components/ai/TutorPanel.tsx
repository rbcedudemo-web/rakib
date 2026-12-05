"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { toBanglaDigits, TUTOR_MAX_QUESTION, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { askTutor, type TutorSource } from "@/lib/tutor/actions";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";

export interface TutorMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  source: TutorSource | null;
}

/** The lesson page's AI Tutor: answers only about this lesson. */
export function TutorPanel({ lessonId, lessonTitle, initial, used: usedAtStart, limit }: {
  lessonId: string;
  lessonTitle: string;
  initial: TutorMessage[];
  used: number;
  limit: number | null;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(String(n)) : String(n));
  const [messages, setMessages] = useState<TutorMessage[]>(initial);
  const [text, setText] = useState("");
  const [used, setUsed] = useState(usedAtStart);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const left = limit === null ? null : Math.max(0, limit - used);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, pending]);

  const send = (q: string) => {
    const question = q.trim();
    if (question.length < 2 || pending) return;
    setError(null);
    const tempId = `u-${Date.now()}`;
    setMessages((m) => [...m, { id: tempId, role: "user", content: question, source: null }]);
    setText("");
    start(async () => {
      const r = await askTutor(lessonId, question);
      if (r.ok) {
        setUsed(r.used);
        setMessages((m) => [...m, { id: `a-${Date.now()}`, role: "assistant", content: r.answer, source: r.source }]);
      } else {
        setError(r.error);
        // The question was not answered: put it back in the box.
        setMessages((m) => m.filter((x) => x.id !== tempId));
        setText(question);
      }
    });
  };

  const starters = [t("tutor.starter.summary"), t("tutor.starter.example"), t("tutor.starter.hard")];

  return (
    <div className="space-y-3">
      <p className="rounded-[10px] border border-primary-200 bg-primary-50 px-3 py-2 text-xs font-semibold text-primary-800" role="note">
        <span aria-hidden="true">🤖 </span>{t("tutor.aiLabel")}
      </p>
      <p className="text-sm text-neutral-600">{t("tutor.intro", { title: lessonTitle })}</p>

      <div ref={listRef} className="max-h-[26rem] space-y-2 overflow-y-auto pr-1" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex flex-wrap gap-1.5">
            {starters.map((s) => (
              <button key={s} type="button" onClick={() => send(s)} disabled={pending}
                className="rounded-full border border-primary-200 bg-primary-50 px-3 py-1.5 text-left text-xs font-semibold text-primary-800 hover:bg-primary-100">
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cn(
              "max-w-[92%] whitespace-pre-line rounded-[12px] px-3 py-2 text-sm leading-relaxed",
              m.role === "user" ? "bg-primary-600 text-white"
                : m.source === "offTopic" ? "bg-highlight-100 text-[#5c3f00]"
                  : "bg-neutral-100 text-neutral-900",
            )}>
              {m.content}
              {m.role === "assistant" && m.source === "bank" && (
                <span className="mt-1 block text-[11px] font-semibold text-primary-700">{t("tutor.fromBank")}</span>
              )}
            </div>
          </div>
        ))}
        {pending && (
          <div className="flex justify-start">
            <div className="rounded-[12px] bg-neutral-100 px-3 py-2 text-sm text-neutral-500">{t("tutor.thinking")}</div>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-[10px] bg-accent-100 px-3 py-2 text-sm text-accent-700">
          {t(error)}
          {error === "tutor.error.noPackage" && (
            <> <Link href="/me/subscription" className="font-semibold underline">{t("home.getPackage")}</Link></>
          )}
        </p>
      )}

      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="space-y-2">
        <label htmlFor="tutor-q" className="sr-only">{t("tutor.ask")}</label>
        <textarea
          id="tutor-q"
          rows={2}
          maxLength={TUTOR_MAX_QUESTION}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
          placeholder={t("tutor.placeholder")}
          disabled={left === 0}
          className="w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-primary-600 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-neutral-500">
            {left === null ? t("tutor.staffNoLimit") : t("tutor.left", { n: num(left), limit: num(limit ?? 0) })}
          </span>
          <Button type="submit" disabled={pending || text.trim().length < 2 || left === 0}>{t("tutor.send")}</Button>
        </div>
      </form>
    </div>
  );
}

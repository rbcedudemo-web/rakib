"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Badge, Button } from "@/components/ui";
import { aiMarkHomeworkNow, markHomeworkAnswer } from "@/lib/school/bank-actions";
import { markHomework } from "@/lib/school/actions";
import type { HomeworkAnswerView } from "@/lib/school/types";

const input = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none";

export function StatusBadge({ status }: { status: HomeworkAnswerView["status"] }) {
  const { t } = useT();
  if (status === "pending") return <Badge tone="amber">{t("school.hw.toMark")}</Badge>;
  if (status === "ai") return <Badge tone="gray">🤖 {t("school.hw.byAi")}</Badge>;
  if (status === "teacher") return <Badge tone="green">{t("school.hw.byTeacher")}</Badge>;
  return null;
}

/**
 * Marks and advice for one written answer. AI's marks are filled in; the teacher's save always
 * wins and can be changed again later. "AI দিয়ে দেখাও" for an answer that still waits.
 */
export function AnswerMarkForm({ answer, max }: { answer: HomeworkAnswerView; max: number }) {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [value, setValue] = useState(answer.marks === null ? "" : String(answer.marks));
  const [note, setNote] = useState(answer.feedback ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm font-semibold text-neutral-800">
          {t("school.hw.marks")} (/{num(max)})
          <input type="number" min={0} max={max} step="0.5" value={value} onChange={(e) => setValue(e.target.value)} className={`${input} w-28`} />
        </label>
        <label className="min-w-0 flex-1 space-y-1 text-sm font-semibold text-neutral-800">
          {t("school.hw.advice")}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} className={input} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={pending || value === ""} onClick={() => start(async () => {
          const r = await markHomeworkAnswer(answer.id, Number(value), note);
          setMsg(r.ok ? { ok: true, key: "school.hw.marksSaved" } : { ok: false, key: r.error });
          if (r.ok) router.refresh();
        })}>{t(answer.status === "teacher" ? "school.hw.changeMarks" : answer.status === "ai" ? "school.hw.keepOrChange" : "school.hw.saveMarks")}</Button>
        {answer.status === "pending" && (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => {
            const r = await aiMarkHomeworkNow(answer.id);
            setMsg(r.ok ? { ok: true, key: "school.hw.aiDone" } : { ok: false, key: r.error });
            router.refresh();
          })}>{pending ? t("school.hw.aiWorking") : t("aimark.one")}</Button>
        )}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{t(msg.key)}</p>}
    </div>
  );
}

/** The teacher's comment on the whole homework of one student (marks come from the questions). */
export function OverallComment({ submissionId, feedback }: { submissionId: string; feedback: string | null }) {
  const { t } = useT();
  const router = useRouter();
  const [note, setNote] = useState(feedback ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-neutral-200 pt-3">
      <label className="min-w-0 flex-1 space-y-1 text-sm font-semibold text-neutral-800">
        {t("school.hw.overall")}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className={input} />
      </label>
      <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => {
        const r = await markHomework(submissionId, 0, note);
        setMsg(r.ok ? { ok: true, key: "school.hw.commentSaved" } : { ok: false, key: r.error });
        if (r.ok) router.refresh();
      })}>{t("school.hw.saveComment")}</Button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "w-full text-sm font-semibold text-primary-700" : "w-full text-sm font-semibold text-accent-700"}>{t(msg.key)}</p>}
    </div>
  );
}

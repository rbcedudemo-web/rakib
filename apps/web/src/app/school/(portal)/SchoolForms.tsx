"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { appendSpoken, VoiceButton } from "@/components/VoiceInput";
import { Button, Card } from "@/components/ui";
import { deleteHomework, markHomework } from "@/lib/school/actions";

const input = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none";
const label = "block space-y-1 text-sm font-semibold text-neutral-800";

function Err({ k }: { k: MessageKey | null }) {
  const { t } = useT();
  return k ? <p role="alert" className="text-sm font-semibold text-accent-700">{t(k)}</p> : null;
}

export function DeleteHomework({ id }: { id: string }) {
  const { t } = useT();
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  if (!sure) return <Button type="button" variant="ghost" onClick={() => setSure(true)}>{t("school.hw.delete")}</Button>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-accent-700">{t("school.hw.deleteSure")}</span>
      <Button type="button" variant="danger" disabled={pending} onClick={() => start(async () => {
        const r = await deleteHomework(id);
        if (r.ok) router.push("/school/homework");
      })}>{t("school.hw.delete")}</Button>
      <Button type="button" variant="ghost" onClick={() => setSure(false)}>{t("school.cancel")}</Button>
    </span>
  );
}

/** Marks and a comment for one answer. */
export function MarkForm({ submissionId, total, marks, feedback }: { submissionId: string; total: number; marks: number | null; feedback: string | null }) {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [value, setValue] = useState(marks === null ? "" : String(marks));
  const [note, setNote] = useState(feedback ?? "");
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm font-semibold text-neutral-800">
          {t("school.hw.marks")} (/{num(total)})
          <input type="number" min={0} max={total} step="0.5" value={value} onChange={(e) => setValue(e.target.value)} className={`${input} w-28`} />
        </label>
        <label className="min-w-0 flex-1 space-y-1 text-sm font-semibold text-neutral-800">
          <span className="flex flex-wrap items-center justify-between gap-2">{t("school.hw.comment")}
            <VoiceButton onText={(x) => setNote((n) => appendSpoken(n, x).slice(0, 2000))} /></span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className={input} />
        </label>
        <Button type="button" disabled={pending || value === ""} onClick={() => start(async () => {
          const r = await markHomework(submissionId, Number(value), note);
          if (!r.ok) { setError(r.error); setSaved(false); return; }
          setError(null); setSaved(true); router.refresh();
        })}>{t("school.hw.saveMarks")}</Button>
      </div>
      {/* AI marking is a paid add-on for schools (plan, 2 Dec): shown, not active in the demo. */}
      <details className="text-sm text-neutral-600">
        <summary className="cursor-pointer font-semibold">🤖 {t("school.ai.title")} <span className="rounded bg-highlight-100 px-1.5 text-xs text-[#7a5300]">{t("school.ai.paid")}</span></summary>
        <div className="mt-2 space-y-1">
          {(["school.ai.p1", "school.ai.p2", "school.ai.p3", "school.ai.p4"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 text-neutral-500"><input type="checkbox" disabled className="h-4 w-4" />{t(k)}</label>
          ))}
          <p className="text-xs">{t("school.ai.note")}</p>
        </div>
      </details>
      {saved && <p role="status" className="text-sm font-semibold text-primary-700">{t("school.hw.marksSaved")}</p>}
      <Err k={error} />
    </div>
  );
}

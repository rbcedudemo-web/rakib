"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button, Card } from "@/components/ui";
import { deleteHomework, markHomework, saveHomework } from "@/lib/school/actions";

const input = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none";
const label = "block space-y-1 text-sm font-semibold text-neutral-800";

function Err({ k }: { k: MessageKey | null }) {
  const { t } = useT();
  return k ? <p role="alert" className="text-sm font-semibold text-accent-700">{t(k)}</p> : null;
}

/** "YYYY-MM-DDTHH:mm" in the browser's own time, for datetime-local. */
function localValue(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** New homework (school teacher or admin). */
export function HomeworkForm() {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState("9");
  const [subject, setSubject] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [total, setTotal] = useState("10");
  const [due, setDue] = useState(() => localValue(new Date(Date.now() + 2 * 86_400_000)));
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <Button type="button" onClick={() => setOpen(true)}>+ {t("school.hw.new")}</Button>;
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold text-neutral-900">{t("school.hw.new")}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{t("class.label")}
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className={input}>
            {[6, 7, 8, 9, 10, 11, 12].map((c) => <option key={c} value={c}>{num(c)}</option>)}
          </select>
        </label>
        <label className={label}>{t("school.hw.subject")}
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={80} placeholder={t("school.hw.subjectExample")} className={input} />
        </label>
      </div>
      <label className={label}>{t("school.hw.title")}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} className={input} />
      </label>
      <label className={label}>{t("school.hw.instructions")}
        <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={4000} rows={4} className={input} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{t("school.hw.total")}
          <input type="number" min={1} max={200} step="0.5" value={total} onChange={(e) => setTotal(e.target.value)} className={input} />
        </label>
        <label className={label}>{t("school.hw.due")}
          <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={input} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => start(async () => {
          const when = new Date(due);
          if (Number.isNaN(when.getTime())) { setError("school.error.due"); return; }
          const r = await saveHomework({ classId: Number(classId), subject, title, instructions, total: Number(total), due: when.toISOString() });
          if (!r.ok) { setError(r.error); return; }
          setError(null); setOpen(false); setTitle(""); setInstructions("");
          router.refresh();
        })}>{t("school.hw.give")}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("school.cancel")}</Button>
      </div>
      <Err k={error} />
    </Card>
  );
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
        if (r.ok) router.push("/school");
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
          {t("school.hw.comment")}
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

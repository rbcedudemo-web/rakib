"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { deleteSyllabusRow, markSyllabus, saveSyllabus } from "@/lib/school/school-life-actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

/** The chapters of one subject, one to a line. */
export function SyllabusForm({ sectionId }: { sectionId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      const chapters = text.split("\n").map((l) => l.trim()).filter(Boolean).map((chapter) => ({ chapter, planned_on: null }));
      start(async () => {
        const r = await saveSyllabus(sectionId, subject, chapters);
        if (!r.ok) return setErr(r.error);
        setSubject(""); setText("");
        router.refresh();
      });
    }}>
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <label className="block text-sm text-neutral-700">{t("school.exam.subject")}
          <input value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={60} className={`mt-1 ${input}`} />
        </label>
        <Button type="submit" disabled={pending}>{t("school.syl.addSubject")}</Button>
      </div>
      <label className="block text-sm text-neutral-700">{t("school.syl.chapters")}
        <textarea value={text} onChange={(e) => setText(e.target.value)} required rows={5} placeholder={t("school.syl.chaptersPh")}
          className="mt-1 w-full rounded-[10px] border border-neutral-300 bg-white p-3 text-base focus:border-primary-500" />
      </label>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </form>
  );
}

/** One chapter's tick: done or not. */
export function ChapterTick({ rowId, done, chapter }: { rowId: string; done: boolean; chapter: string }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm text-neutral-700">
      <input type="checkbox" checked={done} disabled={pending} className="h-4 w-4"
        aria-label={`${chapter} — ${t("school.syl.done")}`}
        onChange={(e) => start(async () => { await markSyllabus(rowId, e.target.checked); router.refresh(); })} />
      {t("school.syl.done")}
    </label>
  );
}

export function DeleteChapter({ rowId }: { rowId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label={t("school.delete")}
      onClick={() => start(async () => { await deleteSyllabusRow(rowId); router.refresh(); })}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50">
      <Trash2 aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

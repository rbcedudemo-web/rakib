"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { deleteExam, publishExam, saveExam, saveGrades, type GradeRow } from "@/lib/school/exam-actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

/** New exam, or a change to one: name and the two dates. */
export function ExamForm({ exam }: { exam?: { id: string; name: string; starts_on: string; ends_on: string } }) {
  const { t } = useT();
  const router = useRouter();
  const [name, setName] = useState(exam?.name ?? "");
  const [starts, setStarts] = useState(exam?.starts_on ?? "");
  const [ends, setEnds] = useState(exam?.ends_on ?? "");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => {
        const r = await saveExam({ id: exam?.id ?? null, name, starts, ends });
        if (!r.ok) return setErr(r.error);
        if (!exam) { setName(""); setStarts(""); setEnds(""); }
        router.refresh();
      });
    }}>
      <label className="block text-sm text-neutral-700">{t("school.exam.name")}
        <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60}
          placeholder={t("school.exam.namePh")} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.exam.starts")}
        <input type="date" value={starts} onChange={(e) => { setStarts(e.target.value); if (!ends) setEnds(e.target.value); }} required className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.exam.ends")}
        <input type="date" value={ends} min={starts || undefined} onChange={(e) => setEnds(e.target.value)} required className={`mt-1 ${input}`} />
      </label>
      <Button type="submit" disabled={pending}>{exam ? t("school.save") : t("school.exam.new")}</Button>
      {err && <p role="alert" className="text-sm text-accent-700 sm:col-span-4">{t(err)}</p>}
    </form>
  );
}

/** Publishing the result, and throwing an unused exam away. */
export function ExamActions({ examId, published }: { examId: string; published: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant={published ? "ghost" : "primary"} disabled={pending}
        onClick={() => start(async () => { const r = await publishExam(examId, !published); if (!r.ok) return setErr(r.error); router.refresh(); })}>
        {published ? t("school.exam.unpublish") : t("school.exam.publish")}
      </Button>
      <Button type="button" variant="ghost" disabled={pending}
        onClick={() => start(async () => { const r = await deleteExam(examId); if (!r.ok) return setErr(r.error); router.push("/school/exams"); router.refresh(); })}>
        <Trash2 aria-hidden="true" className="h-4 w-4" />{t("school.exam.deleteExam")}
      </Button>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </div>
  );
}

/** The school's own grade table: percent, letter and point. */
export function GradeTable({ grades }: { grades: { letter: string; min_percent: number; point: number }[] }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [rows, setRows] = useState<GradeRow[]>(grades.map((g) => ({ letter: g.letter, min_percent: Number(g.min_percent), point: Number(g.point) })));
  const [err, setErr] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const set = (i: number, patch: Partial<GradeRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault(); setErr(null); setSaved(false);
      start(async () => {
        const r = await saveGrades([...rows].sort((a, b) => b.min_percent - a.min_percent));
        if (!r.ok) return setErr(r.error);
        setSaved(true); router.refresh();
      });
    }}>
      <p className="text-sm text-neutral-600">{t("school.grade.note")}</p>
      <ul className="space-y-2">
        <li className="grid grid-cols-[1fr_1fr_1fr_40px] gap-2 text-xs font-semibold text-neutral-500">
          <span>{t("school.grade.letter")}</span><span>{t("school.grade.min")}</span><span>{t("school.grade.point")}</span><span />
        </li>
        {rows.map((r, i) => (
          <li key={i} className="grid grid-cols-[1fr_1fr_1fr_40px] items-center gap-2">
            <input value={r.letter} onChange={(e) => set(i, { letter: e.target.value })} required maxLength={6} aria-label={t("school.grade.letter")} className={input} />
            <input type="number" value={r.min_percent} onChange={(e) => set(i, { min_percent: Number(e.target.value) })} min={0} max={100} step="0.01" required aria-label={t("school.grade.min")} className={input} />
            <input type="number" value={r.point} onChange={(e) => set(i, { point: Number(e.target.value) })} min={0} max={5} step="0.01" required aria-label={t("school.grade.point")} className={input} />
            <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label={t("school.delete")}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {rows.length < 12 && <Button type="button" variant="ghost" onClick={() => setRows((x) => [...x, { letter: "", min_percent: 0, point: 0 }])}><Plus aria-hidden="true" className="h-4 w-4" />{t("school.grade.add")}</Button>}
        <Button type="submit" disabled={pending}>{t("school.save")}</Button>
        {saved && <span className="text-sm text-primary-700">✓ {num(rows.length)}</span>}
      </div>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </form>
  );
}

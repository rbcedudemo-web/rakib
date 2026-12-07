"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { saveMarks } from "@/lib/school/exam-actions";
import { Button } from "@/components/ui";

export interface MarkRow { roster_id: string; roll: number; name: string; marks: number | null; absent: boolean }

/** One paper's mark sheet: a box per student, plus an absent tick. */
export function MarksSheet({ paperId, fullMarks, students }: { paperId: string; fullMarks: number; students: MarkRow[] }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [rows, setRows] = useState<MarkRow[]>(students.map((s) => ({ ...s, marks: s.marks === null ? null : Number(s.marks) })));
  const [err, setErr] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(0);
  const [pending, start] = useTransition();
  const set = (i: number, patch: Partial<MarkRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault(); setErr(null); setSaved(0);
      start(async () => {
        const r = await saveMarks(paperId, rows.map((x) => ({ roster_id: x.roster_id, marks: x.absent ? null : x.marks, absent: x.absent })));
        if (!r.ok) return setErr(r.error);
        setSaved(r.data ?? 0);
        router.refresh();
      });
    }}>
      <p className="text-sm text-neutral-600">{t("school.exam.marksNote")} {t("school.exam.outOf", { n: num(fullMarks) })}</p>
      <ul className="max-w-2xl space-y-2">
        {rows.map((r, i) => (
          <li key={r.roster_id} className="flex flex-col gap-1 border-b border-neutral-100 pb-2 last:border-0 sm:flex-row sm:items-center sm:gap-3">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="w-8 shrink-0 tabular-nums text-sm font-semibold text-neutral-700">{num(r.roll)}</span>
              <span className="min-w-0 flex-1 truncate text-neutral-900">{r.name}</span>
            </span>
            <span className="flex items-center gap-3 pl-10 sm:pl-0">
              <input type="number" inputMode="numeric" min={0} max={fullMarks} step="0.5" disabled={r.absent}
                value={r.marks ?? ""} onChange={(e) => set(i, { marks: e.target.value === "" ? null : Number(e.target.value) })}
                aria-label={`${r.name} — ${t("school.exam.fullMarks")}`}
                className="h-11 w-24 rounded-[10px] border border-neutral-300 bg-white px-2 text-base tabular-nums focus:border-primary-500 disabled:bg-neutral-100" />
              <label className="flex items-center gap-1.5 whitespace-nowrap text-sm text-neutral-700">
                <input type="checkbox" checked={r.absent} onChange={(e) => set(i, { absent: e.target.checked, marks: e.target.checked ? null : r.marks })} className="h-4 w-4" />
                {t("school.exam.absent")}
              </label>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>{t("school.save")}</Button>
        {saved > 0 && <span className="text-sm text-primary-700">✓ {num(saved)}</span>}
      </div>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </form>
  );
}

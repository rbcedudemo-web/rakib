"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, CircleSlash, Clock, FileText } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { saveAttendance, type AttendanceStatus } from "@/lib/school/routine-actions";
import { Button } from "@/components/ui";

export interface AttRow { roster_id: string; roll: number; name: string; student_id: string | null; status: AttendanceStatus | null }

const OPTIONS: { k: AttendanceStatus; icon: typeof Check; cls: string }[] = [
  { k: "present", icon: Check, cls: "bg-primary-600 text-white" },
  { k: "absent", icon: CircleSlash, cls: "bg-accent-600 text-white" },
  { k: "late", icon: Clock, cls: "bg-highlight-500 text-neutral-900" },
  { k: "leave", icon: FileText, cls: "bg-[#6d3fc0] text-white" },
];

/** One day's attendance: everyone starts present, tap to change, save once. */
export function AttendanceSheet({ sectionId, date, students, mayTake }: { sectionId: string; date: string; students: AttRow[]; mayTake: boolean }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>(
    Object.fromEntries(students.map((s) => [s.roster_id, s.status ?? "present"])),
  );
  const [err, setErr] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const counts = OPTIONS.map((o) => ({ k: o.k, n: Object.values(marks).filter((v) => v === o.k).length }));
  if (students.length === 0) return <p className="text-sm text-neutral-600">{t("school.att.noStudents")}</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-sm">
        {counts.map((c) => <span key={c.k} className="rounded-full bg-neutral-100 px-3 py-1 font-semibold text-neutral-700">{t(`school.att.${c.k}` as MessageKey)}: {num(c.n)}</span>)}
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {students.map((s) => (
          <li key={s.roster_id} className="flex flex-wrap items-center gap-2 rounded-[12px] border border-neutral-200 bg-white p-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-100 text-sm font-bold tabular-nums text-neutral-700">{num(s.roll)}</span>
            <span className="min-w-0 flex-1 truncate font-semibold text-neutral-900">{s.name}</span>
            <span className="flex gap-1" role="group" aria-label={s.name}>
              {OPTIONS.map((o) => {
                const on = marks[s.roster_id] === o.k;
                const Icon = o.icon;
                return (
                  <button key={o.k} type="button" disabled={!mayTake} aria-pressed={on} title={t(`school.att.${o.k}` as MessageKey)}
                    onClick={() => { setSaved(false); setMarks((m) => ({ ...m, [s.roster_id]: o.k })); }}
                    className={cn("flex h-9 w-9 items-center justify-center rounded-lg", on ? o.cls : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200", !mayTake && "opacity-60")}>
                    <Icon aria-hidden="true" className="h-4 w-4" />
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
      {mayTake && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={pending} onClick={() => start(async () => {
            setErr(null);
            const r = await saveAttendance(sectionId, date, students.map((s) => ({ roster_id: s.roster_id, status: marks[s.roster_id] })));
            if (!r.ok) return setErr(r.error);
            setSaved(true); router.refresh();
          })}>{t("school.att.save")}</Button>
          {saved && <span className="text-sm font-semibold text-primary-700">✓ {t("school.att.saved")}</span>}
          {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
        </div>
      )}
    </div>
  );
}

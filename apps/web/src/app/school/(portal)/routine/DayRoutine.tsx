"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Ban, RotateCcw, TriangleAlert, UserPlus, X } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { freeTeachers, setSubstitute, type FreeTeacher } from "@/lib/school/routine-actions";
import { Badge, Button } from "@/components/ui";

export interface DayRow {
  id: string; section_id: string; class_id: number; section: string; period: number;
  starts_at: string; ends_at: string; subject: string; room: string | null;
  teacher: string | null; original_teacher: string | null; substitute: boolean; cancelled: boolean; note: string | null; clash: boolean;
  group_code?: "science" | "commerce" | "arts" | null;
}

const hhmm = (t: string) => t.slice(0, 5);

/** One day's periods, with the one-day substitute picker (free teachers first). */
export function DayRoutine({ rows, date, canEdit, showSection = true }: { rows: DayRow[]; date: string; canEdit: boolean; showSection?: boolean }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [open, setOpen] = useState<DayRow | null>(null);
  if (rows.length === 0) return <p className="text-sm text-neutral-600">{t("school.routine.noClasses")}</p>;
  return (
    <>
      <ul className="divide-y divide-neutral-100">
        {rows.map((r) => (
          <li key={r.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5", r.cancelled && "opacity-60")}>
            <span className="w-24 shrink-0 text-sm font-semibold tabular-nums text-neutral-800">{hhmm(r.starts_at)}–{hhmm(r.ends_at)}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-neutral-900">
                {showSection && <span className="text-primary-700">{t("class.label")} {num(r.class_id)} {r.section} · </span>}
                {r.group_code && <span className="mr-1 rounded bg-[#f1ebff] px-1.5 py-0.5 text-xs font-bold text-[#6d3fc0]">{t(`group.${r.group_code}`)}</span>}
                <span className={cn(r.cancelled && "line-through")}>{r.subject}</span>
              </span>
              <span className={cn("block text-sm", r.clash ? "font-semibold text-accent-700" : "text-neutral-600")}>
                {r.clash && <TriangleAlert aria-hidden="true" className="mr-1 inline h-3.5 w-3.5" />}
                {r.teacher ?? t("school.routine.noTeacher")}
                {r.original_teacher && <span className="text-neutral-500"> · {t("school.routine.insteadOf", { name: r.original_teacher })}</span>}
                {r.room && <span className="text-neutral-500"> · {r.room}</span>}
              </span>
            </span>
            {r.cancelled ? <Badge tone="gray">{t("school.routine.cancelled")}</Badge> : r.substitute ? <Badge tone="amber">{t("school.routine.substitute")}</Badge> : null}
            {canEdit && (
              <button type="button" onClick={() => setOpen(r)} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-primary-50 px-3 text-sm font-semibold text-primary-700 hover:bg-primary-100">
                <UserPlus aria-hidden="true" className="h-4 w-4" />{t("school.routine.change")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {open && <SubstituteBox row={open} date={date} onClose={() => setOpen(null)} />}
    </>
  );
}

function SubstituteBox({ row, date, onClose }: { row: DayRow; date: string; onClose: () => void }) {
  const { t } = useT();
  const router = useRouter();
  const [list, setList] = useState<FreeTeacher[] | null>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (list === null && !pending && !err) start(async () => {
    const r = await freeTeachers(row.id, date);
    if (!r.ok) setErr(r.error); else setList(r.data!);
  });
  const apply = (teacherId: string | null, cancel: boolean) => start(async () => {
    const r = await setSubstitute(row.id, date, teacherId, cancel);
    if (!r.ok) return setErr(r.error);
    onClose(); router.refresh();
  });
  const sorted = [...(list ?? [])].sort((a, b) => Number(a.busy) - Number(b.busy));
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-[18px] bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[18px]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-neutral-900">{t("school.routine.substTitle")}</h2>
            <p className="text-sm text-neutral-600">{row.subject} · {t("school.routine.periodN", { n: String(row.period) })}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("shell.close")} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-neutral-100"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-sm text-neutral-600">{t("school.routine.substNote")}</p>
        {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
        <ul className="space-y-1">
          {sorted.map((x) => (
            <li key={x.id}>
              <button type="button" disabled={pending} onClick={() => apply(x.id, false)}
                className="flex w-full items-center gap-2 rounded-[10px] border border-neutral-200 px-3 py-2 text-left text-sm hover:border-primary-600">
                <span className="min-w-0 flex-1 font-semibold text-neutral-900">{x.name ?? "—"}</span>
                {x.busy ? <Badge tone="red">{t("school.routine.busy")}</Badge> : <Badge tone="green">{t("school.routine.free")}</Badge>}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-3">
          <Button type="button" variant="ghost" disabled={pending} onClick={() => apply(null, true)}><Ban aria-hidden="true" className="h-4 w-4" />{t("school.routine.cancelClass")}</Button>
          {(row.substitute || row.cancelled) && <Button type="button" variant="ghost" disabled={pending} onClick={() => apply(null, false)}><RotateCcw aria-hidden="true" className="h-4 w-4" />{t("school.routine.undo")}</Button>}
        </div>
      </div>
    </div>
  );
}

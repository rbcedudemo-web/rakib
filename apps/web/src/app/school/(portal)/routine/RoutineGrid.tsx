"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type DragEvent } from "react";
import { TriangleAlert, X } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { saveRoutineCell, swapRoutineCells } from "@/lib/school/routine-actions";
import { Button } from "@/components/ui";

export interface Period { id: string; number: number; starts_at: string; ends_at: string; is_break: boolean; name: string | null }
export interface Cell { id: string; weekday: number; period_id: string; subject: string; teacher_id: string | null; teacher: string | null; room: string | null; clash: boolean }
export interface Teacher { id: string; name: string | null }

/** Saturday to Thursday; Friday (5) is the weekly holiday. */
export const WEEKDAYS = [6, 0, 1, 2, 3, 4];
const DAY_KEYS: MessageKey[] = ["day.sun", "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat"];
const hhmm = (t: string) => t.slice(0, 5);

/**
 * The week's routine. A period is dragged onto another to swap the two (on a
 * phone: tap one, then the other). A cell whose teacher is somewhere else at
 * the same time turns red.
 */
export function RoutineGrid({ sectionId, periods, cells, teachers, canEdit }: {
  sectionId: string; periods: Period[]; cells: Cell[]; teachers: Teacher[]; canEdit: boolean;
}) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [picked, setPicked] = useState<{ weekday: number; periodId: string } | null>(null);
  const [editing, setEditing] = useState<{ weekday: number; periodId: string } | null>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [, start] = useTransition();
  const at = (weekday: number, periodId: string) => cells.find((c) => c.weekday === weekday && c.period_id === periodId);

  const move = (to: { weekday: number; periodId: string }) => {
    if (!picked || (picked.weekday === to.weekday && picked.periodId === to.periodId)) return setPicked(null);
    const from = picked;
    setPicked(null);
    start(async () => {
      const r = await swapRoutineCells(sectionId, from, to);
      if (!r.ok) setErr(r.error);
      router.refresh();
    });
  };

  const onDrop = (e: DragEvent, to: { weekday: number; periodId: string }) => { e.preventDefault(); move(to); };

  return (
    <div className="space-y-2">
      {canEdit && <p className="text-sm text-neutral-600">{t("school.routine.help")}</p>}
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
      <div className="overflow-x-auto rounded-[14px] border border-neutral-200 bg-white p-2">
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `96px repeat(${WEEKDAYS.length}, minmax(130px, 1fr))`, minWidth: 880 }}>
          <div />
          {WEEKDAYS.map((d) => <div key={d} className="px-1 pb-1 text-center text-sm font-semibold text-neutral-700">{t(DAY_KEYS[d])}</div>)}
          {periods.map((p) => (
            <div key={p.id} className="contents">
              <div className="flex flex-col justify-center rounded-[10px] bg-neutral-50 px-2 py-1.5 text-xs">
                <span className="font-semibold text-neutral-800">{p.is_break ? (p.name || t("school.routine.break")) : t("school.routine.periodN", { n: num(p.number) })}</span>
                <span className="tabular-nums text-neutral-500">{hhmm(p.starts_at)}–{hhmm(p.ends_at)}</span>
              </div>
              {WEEKDAYS.map((d) => {
                const c = at(d, p.id);
                const isPicked = picked?.weekday === d && picked.periodId === p.id;
                if (p.is_break) return <div key={d} className="rounded-[10px] bg-neutral-50" />;
                return (
                  <div key={d}
                    draggable={canEdit && !!c}
                    onDragStart={() => setPicked({ weekday: d, periodId: p.id })}
                    onDragOver={(e) => canEdit && e.preventDefault()}
                    onDrop={(e) => canEdit && onDrop(e, { weekday: d, periodId: p.id })}
                    onClick={() => { if (!canEdit) return; if (picked) move({ weekday: d, periodId: p.id }); else if (c) setPicked({ weekday: d, periodId: p.id }); else setEditing({ weekday: d, periodId: p.id }); }}
                    onDoubleClick={() => canEdit && setEditing({ weekday: d, periodId: p.id })}
                    className={cn("min-h-[58px] rounded-[10px] border p-2 text-left text-sm",
                      canEdit && "cursor-grab",
                      c?.clash ? "border-accent-500 bg-accent-50" : "border-neutral-200 bg-white",
                      isPicked && "outline outline-2 outline-offset-1 outline-[#2563c9]")}>
                    {c ? (
                      <>
                        <div className="font-semibold text-neutral-900">{c.subject}</div>
                        <div className={cn("flex items-center gap-1 text-xs", c.clash ? "font-semibold text-accent-700" : "text-neutral-600")}>
                          {c.clash && <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />}
                          {c.teacher ?? t("school.routine.noTeacher")}
                        </div>
                        {c.clash && <div className="text-[11px] font-semibold text-accent-700">{t("school.routine.clash")}</div>}
                      </>
                    ) : canEdit ? <span className="text-xs text-neutral-400">+ {t("school.routine.add")}</span> : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {editing && (
        <CellForm sectionId={sectionId} weekday={editing.weekday} periodId={editing.periodId}
          cell={at(editing.weekday, editing.periodId)} teachers={teachers} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

function CellForm({ sectionId, weekday, periodId, cell, teachers, onClose }: {
  sectionId: string; weekday: number; periodId: string; cell?: Cell; teachers: Teacher[]; onClose: () => void;
}) {
  const { t } = useT();
  const router = useRouter();
  const [subject, setSubject] = useState(cell?.subject ?? "");
  const [teacher, setTeacher] = useState(cell?.teacher_id ?? "");
  const [room, setRoom] = useState(cell?.room ?? "");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const save = (clear: boolean) => start(async () => {
    const r = await saveRoutineCell({ sectionId, weekday, periodId, subject: clear ? "" : subject, teacherId: teacher || null, room });
    if (!r.ok) return setErr(r.error);
    onClose(); router.refresh();
  });
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <form className="w-full max-w-md space-y-3 rounded-t-[18px] bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[18px]"
        onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-neutral-900">{t("school.routine.cellTitle", { day: t(DAY_KEYS[weekday]) })}</h2>
          <button type="button" onClick={onClose} aria-label={t("shell.close")} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-neutral-100"><X className="h-5 w-5" /></button>
        </div>
        <label className="block space-y-1 text-sm"><span>{t("school.routine.subject")}</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={60} required className={input} autoFocus /></label>
        <label className="block space-y-1 text-sm"><span>{t("school.routine.teacher")}</span>
          <select value={teacher} onChange={(e) => setTeacher(e.target.value)} className={input}>
            <option value="">{t("school.routine.noTeacher")}</option>
            {teachers.map((x) => <option key={x.id} value={x.id}>{x.name ?? "—"}</option>)}
          </select></label>
        <label className="block space-y-1 text-sm"><span>{t("school.routine.room")}</span>
          <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={20} className={input} /></label>
        {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>{t("school.save")}</Button>
          {cell && <Button type="button" variant="ghost" disabled={pending} onClick={() => save(true)}>{t("school.routine.clear")}</Button>}
          <Button type="button" variant="ghost" onClick={onClose}>{t("school.cancel")}</Button>
        </div>
      </form>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type DragEvent } from "react";
import { TriangleAlert, X } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { saveRoutineCell, swapRoutineCells, type GroupCode } from "@/lib/school/routine-actions";
import { Button } from "@/components/ui";

export interface Period { id: string; number: number; starts_at: string; ends_at: string; is_break: boolean; name: string | null }
export interface Cell { id: string; weekday: number; period_id: string; subject: string; teacher_id: string | null; teacher: string | null; room: string | null; clash: boolean; group_code?: GroupCode | null }
export interface Teacher { id: string; name: string | null }

/** Saturday to Thursday; Friday (5) is the weekly holiday. */
export const WEEKDAYS = [6, 0, 1, 2, 3, 4];
const DAY_KEYS: MessageKey[] = ["day.sun", "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat"];
const hhmm = (t: string) => t.slice(0, 5);
export const GROUP_CODES: GroupCode[] = ["science", "commerce", "arts"];

/**
 * The week's routine. A period is dragged onto another to swap the two (on a
 * phone: tap one, then the other). A cell whose teacher is somewhere else at
 * the same time turns red.
 */
export function RoutineGrid({ sectionId, periods, cells, teachers, canEdit, mixed = false }: {
  sectionId: string; periods: Period[]; cells: Cell[]; teachers: Teacher[]; canEdit: boolean; mixed?: boolean;
}) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [picked, setPicked] = useState<{ weekday: number; periodId: string } | null>(null);
  const [editing, setEditing] = useState<{ weekday: number; periodId: string } | null>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [, start] = useTransition();
  const at = (weekday: number, periodId: string) => cells.filter((c) => c.weekday === weekday && c.period_id === periodId);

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
                const lines = at(d, p.id);
                const has = lines.length > 0;
                const clash = lines.some((c) => c.clash);
                const split = lines.some((c) => c.group_code);
                const isPicked = picked?.weekday === d && picked.periodId === p.id;
                if (p.is_break) return <div key={d} className="rounded-[10px] bg-neutral-50" />;
                return (
                  <div key={d}
                    draggable={canEdit && has}
                    onDragStart={() => setPicked({ weekday: d, periodId: p.id })}
                    onDragOver={(e) => canEdit && e.preventDefault()}
                    onDrop={(e) => canEdit && onDrop(e, { weekday: d, periodId: p.id })}
                    onClick={() => { if (!canEdit) return; if (picked) move({ weekday: d, periodId: p.id }); else if (has) setPicked({ weekday: d, periodId: p.id }); else setEditing({ weekday: d, periodId: p.id }); }}
                    onDoubleClick={() => canEdit && setEditing({ weekday: d, periodId: p.id })}
                    className={cn("min-h-[58px] rounded-[10px] border p-2 text-left text-sm",
                      canEdit && "cursor-grab",
                      clash ? "border-accent-500 bg-accent-50" : split ? "border-[#c9b8ef] bg-[#f7f3ff]" : "border-neutral-200 bg-white",
                      isPicked && "outline outline-2 outline-offset-1 outline-[#2563c9]")}>
                    {split ? (
                      <ul className="space-y-1">
                        <li className="text-[10px] font-bold uppercase tracking-wide text-[#6d3fc0]">{t("school.routine.split")}</li>
                        {lines.map((c) => (
                          <li key={c.id} className="leading-tight">
                            <span className="mr-1 whitespace-nowrap rounded bg-white px-1 text-[10px] font-bold text-[#6d3fc0] ring-1 ring-[#c9b8ef]">{c.group_code ? t(`group.${c.group_code}`) : ""}</span>
                            <b className="text-xs text-neutral-900">{c.subject}</b>
                            <span className={cn("block text-[11px]", c.clash ? "font-semibold text-accent-700" : "text-neutral-600")}>
                              {c.clash && <TriangleAlert aria-hidden="true" className="mr-0.5 inline h-3 w-3" />}{c.teacher ?? t("school.routine.noTeacher")}{c.room ? ` · ${c.room}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : has ? (
                      <>
                        <div className="font-semibold text-neutral-900">{lines[0].subject}</div>
                        <div className={cn("flex items-center gap-1 text-xs", clash ? "font-semibold text-accent-700" : "text-neutral-600")}>
                          {clash && <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />}
                          {lines[0].teacher ?? t("school.routine.noTeacher")}
                        </div>
                        {clash && <div className="text-[11px] font-semibold text-accent-700">{t("school.routine.clash")}</div>}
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
          lines={at(editing.weekday, editing.periodId)} teachers={teachers} mixed={mixed} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

interface Line { subject: string; teacher: string; room: string }
const blank: Line = { subject: "", teacher: "", room: "" };
const toLine = (c?: Cell): Line => (c ? { subject: c.subject, teacher: c.teacher_id ?? "", room: c.room ?? "" } : blank);

/**
 * One cell. In a mixed class 9-10 section a period can be split: science,
 * business and humanities students each go to their own subject, teacher and room.
 */
function CellForm({ sectionId, weekday, periodId, lines, teachers, mixed, onClose }: {
  sectionId: string; weekday: number; periodId: string; lines: Cell[]; teachers: Teacher[]; mixed: boolean; onClose: () => void;
}) {
  const { t } = useT();
  const router = useRouter();
  const wasSplit = lines.some((c) => c.group_code);
  const [split, setSplit] = useState(wasSplit);
  const [whole, setWhole] = useState<Line>(toLine(lines.find((c) => !c.group_code)));
  const [byGroup, setByGroup] = useState<Record<GroupCode, Line>>(() => ({
    science: toLine(lines.find((c) => c.group_code === "science")),
    commerce: toLine(lines.find((c) => c.group_code === "commerce")),
    arts: toLine(lines.find((c) => c.group_code === "arts")),
  }));
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const base = { sectionId, weekday, periodId };
  const save = (clear: boolean) => start(async () => {
    setErr(null);
    const calls: Parameters<typeof saveRoutineCell>[0][] = [];
    if (clear) {
      if (lines.some((c) => !c.group_code)) calls.push({ ...base, subject: "" });
      for (const g of GROUP_CODES) if (lines.some((c) => c.group_code === g)) calls.push({ ...base, subject: "", group: g });
    } else if (!split) {
      calls.push({ ...base, subject: whole.subject, teacherId: whole.teacher || null, room: whole.room });
    } else {
      for (const g of GROUP_CODES) {
        const l = byGroup[g];
        if (l.subject.trim()) calls.push({ ...base, subject: l.subject, teacherId: l.teacher || null, room: l.room, group: g });
        else if (lines.some((c) => c.group_code === g)) calls.push({ ...base, subject: "", group: g });
      }
      if (!calls.some((c) => c.subject.trim())) return setErr("school.routine.splitEmpty");
    }
    for (const c of calls) {
      const r = await saveRoutineCell(c);
      if (!r.ok) return setErr(r.error);
    }
    onClose(); router.refresh();
  });
  const fields = (l: Line, set: (l: Line) => void, compact = false) => (
    <div className={compact ? "grid gap-2 sm:grid-cols-[1.2fr_1.2fr_0.6fr]" : "space-y-3"}>
      <label className="block space-y-1 text-sm"><span>{t("school.routine.subject")}</span>
        <input value={l.subject} onChange={(e) => set({ ...l, subject: e.target.value })} maxLength={60} required={!compact} className={input} /></label>
      <label className="block space-y-1 text-sm"><span>{t("school.routine.teacher")}</span>
        <select value={l.teacher} onChange={(e) => set({ ...l, teacher: e.target.value })} className={input}>
          <option value="">{t("school.routine.noTeacher")}</option>
          {teachers.map((x) => <option key={x.id} value={x.id}>{x.name ?? "—"}</option>)}
        </select></label>
      <label className="block space-y-1 text-sm"><span>{t("school.routine.room")}</span>
        <input value={l.room} onChange={(e) => set({ ...l, room: e.target.value })} maxLength={20} className={input} /></label>
    </div>
  );
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <form className={cn("max-h-[92vh] w-full space-y-3 overflow-y-auto rounded-t-[18px] bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[18px]", split ? "max-w-2xl" : "max-w-md")}
        onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-neutral-900">{t("school.routine.cellTitle", { day: t(DAY_KEYS[weekday]) })}</h2>
          <button type="button" onClick={onClose} aria-label={t("shell.close")} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-neutral-100"><X className="h-5 w-5" /></button>
        </div>
        {mixed && (
          <div className="flex gap-1 rounded-[12px] border border-neutral-200 bg-neutral-50 p-1" role="radiogroup">
            {[false, true].map((v) => (
              <button key={String(v)} type="button" role="radio" aria-checked={split === v} onClick={() => setSplit(v)}
                className={cn("min-h-10 flex-1 rounded-[9px] px-3 text-sm font-semibold", split === v ? "bg-primary-600 text-white" : "text-neutral-700 hover:bg-white")}>
                {t(v ? "school.routine.split" : "school.routine.whole")}
              </button>
            ))}
          </div>
        )}
        {split ? (
          <div className="space-y-3">
            <p className="text-sm text-neutral-600">{t("school.routine.splitHelp")}</p>
            {GROUP_CODES.map((g) => (
              <fieldset key={g} className="rounded-[12px] border border-[#c9b8ef] bg-[#f7f3ff] p-3">
                <legend className="px-1 text-sm font-bold text-[#6d3fc0]">{t(`group.${g}`)}</legend>
                {fields(byGroup[g], (l) => setByGroup((x) => ({ ...x, [g]: l })), true)}
              </fieldset>
            ))}
          </div>
        ) : fields(whole, setWhole)}
        {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>{t("school.save")}</Button>
          {lines.length > 0 && <Button type="button" variant="ghost" disabled={pending} onClick={() => save(true)}>{t("school.routine.clear")}</Button>}
          <Button type="button" variant="ghost" onClick={onClose}>{t("school.cancel")}</Button>
        </div>
      </form>
    </div>
  );
}

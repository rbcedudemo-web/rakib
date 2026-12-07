"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { deleteSchoolSection, saveSchoolSection, saveSchoolYear, setSectionShift } from "@/lib/school/foundation-actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";
const CLASSES = [6, 7, 8, 9, 10, 11, 12];
const GROUPS = ["science", "commerce", "arts"] as const;

export interface SectionRow { id: string; class_id: number; name: string; group_code: string | null; shift?: string | null; class_teacher_id: string | null; class_teacher: string | null; roster: number; matched: number }
export interface Teacher { id: string; name: string | null }

export function YearForm({ hasYear }: { hasYear: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const y = new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0);
  const [open, setOpen] = useState(!hasYear);
  const [name, setName] = useState(String(y));
  const [starts, setStarts] = useState(`${y}-01-01`);
  const [ends, setEnds] = useState(`${y}-12-31`);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)}><Plus aria-hidden="true" className="h-4 w-4" />{t("school.year.new")}</Button>;
  return (
    <form className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => { const r = await saveSchoolYear(name, starts, ends); if (!r.ok) return setErr(r.error); setOpen(false); router.refresh(); });
    }}>
      <label className="space-y-1 text-sm"><span>{t("school.year.name")}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required className={input} /></label>
      <label className="space-y-1 text-sm"><span>{t("school.year.starts")}</span><input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} required className={input} /></label>
      <label className="space-y-1 text-sm"><span>{t("school.year.ends")}</span><input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} required className={input} /></label>
      <Button type="submit" disabled={pending}>{t("school.year.save")}</Button>
      {hasYear && <p className="text-xs text-neutral-500 sm:col-span-4">{t("school.year.newNote")}</p>}
      {err && <p role="alert" className="text-sm text-accent-700 sm:col-span-4">{t(err)}</p>}
    </form>
  );
}

export function SectionForm({ initial, teachers, onDone }: { initial?: SectionRow; teachers: Teacher[]; onDone?: () => void }) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [klass, setKlass] = useState(String(initial?.class_id ?? 9));
  const [name, setName] = useState(initial?.name ?? "");
  const [group, setGroup] = useState(initial?.group_code ?? "");
  const [teacher, setTeacher] = useState(initial?.class_teacher_id ?? "");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const showGroup = Number(klass) >= 9;
  return (
    <form className="grid gap-2 sm:grid-cols-[110px_1fr_1fr_1.4fr_auto] sm:items-end" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => {
        const r = await saveSchoolSection({ id: initial?.id, classId: Number(klass), name, group: showGroup ? group : null, teacherId: teacher || null });
        if (!r.ok) return setErr(r.error);
        if (!initial) setName("");
        onDone?.(); router.refresh();
      });
    }}>
      <label className="space-y-1 text-sm"><span>{t("class.label")}</span>
        <select value={klass} onChange={(e) => setKlass(e.target.value)} className={input}>{CLASSES.map((c) => <option key={c} value={c}>{num(c)}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>{t("school.section")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required placeholder={t("school.section.placeholder")} className={input} /></label>
      <label className="space-y-1 text-sm"><span>{t("school.group")}</span>
        <select value={showGroup ? group : ""} disabled={!showGroup} onChange={(e) => setGroup(e.target.value)} className={input}>
          <option value="">{t(showGroup ? "school.group.mixed" : "school.group.none")}</option>
          {GROUPS.map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
        </select></label>
      <label className="space-y-1 text-sm"><span>{t("school.classTeacher")}</span>
        <select value={teacher} onChange={(e) => setTeacher(e.target.value)} className={input}>
          <option value="">{t("school.classTeacher.none")}</option>
          {teachers.map((x) => <option key={x.id} value={x.id}>{x.name ?? "—"}</option>)}
        </select></label>
      <Button type="submit" disabled={pending}>{initial ? t("school.save") : <><Plus aria-hidden="true" className="h-4 w-4" />{t("school.section.add")}</>}</Button>
      {err && <p role="alert" className="text-sm text-accent-700 sm:col-span-5">{t(err)}</p>}
    </form>
  );
}

export function SectionActions({ row, teachers }: { row: SectionRow; teachers: Teacher[] }) {
  const { t } = useT();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (edit) return <div className="col-span-full rounded-[10px] bg-neutral-50 p-3"><SectionForm initial={row} teachers={teachers} onDone={() => setEdit(false)} /></div>;
  return (
    <span className="flex items-center gap-1">
      <select value={row.shift ?? ""} disabled={pending} aria-label={t("school.shift")} title={t("school.shift")}
        onChange={(e) => { const v = e.target.value; setErr(null); start(async () => { const r = await setSectionShift(row.id, v || null); if (!r.ok) setErr(r.error); else router.refresh(); }); }}
        className="h-9 rounded-lg border border-neutral-300 bg-white px-2 text-sm">
        <option value="">{t("school.shift.none")}</option>
        <option value="morning">{t("school.shift.morning")}</option>
        <option value="day">{t("school.shift.day")}</option>
      </select>
      <button type="button" onClick={() => setEdit(true)} aria-label={t("school.edit")} title={t("school.edit")} className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100"><Pencil className="h-4 w-4" /></button>
      <button type="button" disabled={pending} aria-label={t("school.delete")} title={t("school.delete")} className="flex h-9 w-9 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50"
        onClick={() => start(async () => { const r = await deleteSchoolSection(row.id); if (!r.ok) setErr(r.error); else router.refresh(); })}><Trash2 className="h-4 w-4" /></button>
      {err && <span role="alert" className="text-xs text-accent-700">{t(err)}</span>}
    </span>
  );
}

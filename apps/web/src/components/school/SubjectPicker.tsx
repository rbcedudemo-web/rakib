"use client";

import { useEffect, useState } from "react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { loadChapters, type ChapterInfo } from "@/lib/school/bank-actions";

export interface PickSubject { id: string; class_id: number; version: string; group_code: string | null; name_bn: string; name_en: string }
/** chapter: a chapter name picked from the list, or typed (part of a name is enough to search). */
export interface SubjectPick { classId: number; subjectId: string; chapter: string }

export const CLASSES = [6, 7, 8, 9, 10, 11, 12] as const;
export const pickInput = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none";
const label = "block space-y-1 text-sm font-semibold text-neutral-800";

/** The subjects of a class, with the version (and group) added when the class has more than one. */
export function useSubjectLabels(subjects: PickSubject[]) {
  const { t, locale } = useT();
  return (classId: number) => {
    const list = subjects.filter((s) => s.class_id === classId);
    const versions = new Set(list.map((s) => s.version));
    return list.map((s) => {
      const name = locale === "bn" ? s.name_bn : s.name_en;
      const extra = [
        versions.size > 1 ? t(`version.${s.version}` as MessageKey) : null,
        s.group_code ? t(`group.${s.group_code}` as MessageKey) : null,
      ].filter(Boolean);
      return { id: s.id, label: extra.length ? `${name} (${extra.join(", ")})` : name, name };
    });
  };
}

/** Chapters of a class + subject from both banks (RBC chapters and the school's own). */
export function useChapters(classId: number, subjectId: string) {
  const [list, setList] = useState<ChapterInfo[]>([]);
  useEffect(() => {
    let live = true;
    void loadChapters(classId, subjectId || null).then((r) => { if (live) setList(r); });
    return () => { live = false; };
  }, [classId, subjectId]);
  return list;
}

/**
 * Class, then a subject of that class, then a chapter: picked from the list of every chapter
 * both banks know (with how many questions each has), or typed. With `all`, the lists also
 * offer "all" (for filters). `onPickChapter` fires only when a chapter is picked from the list.
 */
export function SubjectPicker({ subjects, value, onChange, all = false, onPickChapter }: {
  subjects: PickSubject[]; value: SubjectPick; onChange: (v: SubjectPick) => void; all?: boolean; onPickChapter?: (name: string) => void;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const subjectsOf = useSubjectLabels(subjects);
  const list = subjectsOf(value.classId);
  const chapters = useChapters(value.classId, value.subjectId);
  const inList = chapters.some((c) => c.name === value.chapter);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{t("class.label")}
          <select value={value.classId} className={pickInput}
            onChange={(e) => onChange({ classId: Number(e.target.value), subjectId: "", chapter: "" })}>
            {CLASSES.map((c) => <option key={c} value={c}>{num(c)}</option>)}
          </select>
        </label>
        <label className={label}>{t("school.hw.subject")}
          <select value={value.subjectId} className={pickInput}
            onChange={(e) => onChange({ ...value, subjectId: e.target.value, chapter: "" })}>
            <option value="">{t(all ? "school.bank.allSubjects" : "school.bank.pickSubject")}</option>
            {list.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{t("school.bank.chapter")}
          <select value={inList ? value.chapter : ""} className={pickInput} disabled={!value.subjectId && !all}
            onChange={(e) => { onChange({ ...value, chapter: e.target.value }); if (e.target.value) onPickChapter?.(e.target.value); }}>
            <option value="">{t(chapters.length ? (all ? "school.bank.allChapters" : "school.bank.pickChapter") : "school.bank.noChaptersYet")}</option>
            {chapters.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({t("school.bank.chapterCounts", { own: num(c.own), rbc: num(c.rbc) })})
              </option>
            ))}
          </select>
        </label>
        <label className={label}>{t("school.bank.chapterType")}
          <input value={inList ? "" : value.chapter} maxLength={150} className={pickInput} disabled={!value.subjectId && !all}
            placeholder={t("school.bank.chapterTypeHint")}
            onChange={(e) => onChange({ ...value, chapter: e.target.value })} />
        </label>
      </div>
    </div>
  );
}

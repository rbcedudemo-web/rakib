"use client";

import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";

export interface PickSubject { id: string; class_id: number; version: string; group_code: string | null; name_bn: string; name_en: string }
export interface PickChapter { id: string; subject_id: string; title: string }
export interface SubjectPick { classId: number; subjectId: string; chapterId: string }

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

/**
 * Class, then a subject of that class, then a chapter of that subject. With `all`, each
 * dropdown also offers "all" (for filters). The chapter list says when the subject has none.
 */
export function SubjectPicker({ subjects, chapters, value, onChange, all = false, chapterLabel }: {
  subjects: PickSubject[]; chapters: PickChapter[]; value: SubjectPick; onChange: (v: SubjectPick) => void; all?: boolean; chapterLabel?: MessageKey;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const subjectsOf = useSubjectLabels(subjects);
  const list = subjectsOf(value.classId);
  const chs = chapters.filter((c) => c.subject_id === value.subjectId);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={label}>{t("class.label")}
        <select value={value.classId} className={pickInput}
          onChange={(e) => onChange({ classId: Number(e.target.value), subjectId: "", chapterId: "" })}>
          {CLASSES.map((c) => <option key={c} value={c}>{num(c)}</option>)}
        </select>
      </label>
      <label className={label}>{t("school.hw.subject")}
        <select value={value.subjectId} className={pickInput}
          onChange={(e) => onChange({ ...value, subjectId: e.target.value, chapterId: "" })}>
          <option value="">{t(all ? "school.bank.allSubjects" : "school.bank.pickSubject")}</option>
          {list.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label className={label}>{t(chapterLabel ?? "school.bank.chapter")}
        <select value={value.chapterId} className={pickInput} disabled={!value.subjectId}
          onChange={(e) => onChange({ ...value, chapterId: e.target.value })}>
          <option value="">{t(all ? "school.bank.allChapters" : chs.length ? "school.bank.pickChapter" : "school.bank.noChapters")}</option>
          {chs.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </label>
    </div>
  );
}

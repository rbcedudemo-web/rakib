"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import {
  parseCalendarRows, parseExamPapers, parseMarksSheet, parseRoutineBook, toBanglaDigits,
  type CalendarParse, type MarksParse, type MessageKey, type PaperParse, type RoutineParse,
} from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { importCalendar, importMarks, importPapers, importRoutine } from "@/lib/school/import-actions";
import { Button } from "@/components/ui";

type Kind = "routine" | "calendar" | "papers" | "marks";
type Parsed =
  | { kind: "routine"; p: RoutineParse }
  | { kind: "calendar"; p: CalendarParse }
  | { kind: "papers"; p: PaperParse }
  | { kind: "marks"; p: MarksParse };
interface Sheet { sheet: string; data: unknown[][] }

const SAMPLE: Record<Kind, string> = {
  routine: "/samples/school-routine.xlsx",
  calendar: "/samples/school-exams-calendar.xlsx",
  papers: "/samples/school-exams-calendar.xlsx",
  marks: "/samples/school-exams-calendar.xlsx",
};

/** Reads every sheet and keeps the first one that fits (the routine uses all section sheets). */
function parse(kind: Kind, sheets: Sheet[]): Parsed | null {
  if (kind === "routine") return { kind, p: parseRoutineBook(sheets) };
  for (const s of sheets) {
    if (kind === "calendar") { const p = parseCalendarRows(s.data); if (!p.missing && p.rows.length) return { kind, p }; }
    if (kind === "papers") { const p = parseExamPapers(s.data); if (!p.missing && p.rows.length) return { kind, p }; }
    if (kind === "marks") { const p = parseMarksSheet(s.data); if (!p.missing && p.marks.length) return { kind, p }; }
  }
  return null;
}

/**
 * "From Excel" for the routine, the calendar, an exam routine and an exam's marks:
 * pick the file (the same layout as the sample), see what was found, then save.
 */
export function ImportBox({ kind, examId, sectionId }: { kind: Kind; examId?: string; sectionId?: string }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [msg, setMsg] = useState<ReactNode>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setMsg(null); setParsed(null);
    try {
      const mod = await import("read-excel-file/browser");
      const sheets = (await mod.default(f)) as unknown as Sheet[];
      const p = parse(kind, sheets);
      if (!p || (p.kind === "routine" && p.p.sections.length === 0)) return setErr("school.import.notFound");
      setParsed(p);
    } catch {
      setErr("school.roster.err.file");
    }
  };

  const count = !parsed ? 0 : parsed.kind === "routine" ? parsed.p.sections.reduce((a, s) => a + s.cells.length, 0)
    : parsed.kind === "marks" ? parsed.p.marks.length : parsed.p.rows.length;
  const problems = !parsed || parsed.kind === "routine" ? [] : parsed.p.problems.map((x) => x.line);

  const save = () => start(async () => {
    if (!parsed) return;
    setErr(null);
    const list = (xs: (string | number)[]) => xs.map((x) => num(x)).join(", ");
    if (parsed.kind === "routine") {
      const r = await importRoutine(parsed.p.sections);
      if (!r.ok) return setErr(r.error);
      const d = r.data!;
      setMsg(<>
        <p>{t("school.import.routineDone", { sections: num(d.sections), cells: num(d.cells) })}</p>
        {d.missing_sections.length > 0 && <p className="text-accent-700">{t("school.import.missingSections", { list: d.missing_sections.join(", ") })}</p>}
        {d.unknown_teachers.length > 0 && <p className="text-accent-700">{t("school.import.unknownTeachers", { list: d.unknown_teachers.join(", ") })}</p>}
        {d.no_period > 0 && <p className="text-accent-700">{t("school.import.noPeriod", { n: num(d.no_period) })}</p>}
      </>);
    } else if (parsed.kind === "calendar") {
      const r = await importCalendar(parsed.p.rows);
      if (!r.ok) return setErr(r.error);
      setMsg(<p>{t("school.import.calendarDone", { n: num(r.data!.added), same: num(r.data!.already) })}</p>);
    } else if (parsed.kind === "papers") {
      const r = await importPapers(examId!, parsed.p.rows);
      if (!r.ok) return setErr(r.error);
      setMsg(<>
        <p>{t("school.import.papersDone", { n: num(r.data!.added) })}</p>
        {r.data!.missing_sections.length > 0 && <p className="text-accent-700">{t("school.import.missingSections", { list: r.data!.missing_sections.join(", ") })}</p>}
      </>);
    } else {
      const r = await importMarks(examId!, sectionId!, parsed.p.marks);
      if (!r.ok) return setErr(r.error);
      const d = r.data!;
      setMsg(<>
        <p>{t("school.import.marksDone", { n: num(d.saved) })}</p>
        {d.unknown_subjects.length > 0 && <p className="text-accent-700">{t("school.import.unknownSubjects", { list: d.unknown_subjects.join(", ") })}</p>}
        {d.unknown_rolls.length > 0 && <p className="text-accent-700">{t("school.import.unknownRolls", { list: list(d.unknown_rolls) })}</p>}
        {d.out_of_range > 0 && <p className="text-accent-700">{t("school.import.outOfRange", { n: num(d.out_of_range) })}</p>}
      </>);
    }
    setParsed(null);
    router.refresh();
  });

  if (!open)
    return (
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />{t(`school.import.${kind}.open` as MessageKey)}
      </Button>
    );
  return (
    <div className="space-y-3 rounded-[14px] border border-primary-200 bg-primary-50/30 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-neutral-900">{t(`school.import.${kind}.open` as MessageKey)}</h3>
          <p className="mt-0.5 text-sm text-neutral-600">{t(`school.import.${kind}.note` as MessageKey)}</p>
        </div>
        <button type="button" onClick={() => { setOpen(false); setParsed(null); setMsg(null); }} aria-label={t("shell.close")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-white"><X className="h-5 w-5" /></button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border-2 border-dashed border-primary-300 bg-white px-4 text-sm font-semibold text-primary-800 hover:border-primary-500">
          <FileSpreadsheet aria-hidden="true" className="h-5 w-5" />{t("school.roster.pickFile")}
          <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <a href={SAMPLE[kind]} download className="text-sm font-semibold text-primary-700 hover:underline">{t("school.import.sample")}</a>
      </div>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
      {parsed && (
        <div className="space-y-2 rounded-[10px] bg-white p-3 text-sm">
          {parsed.kind === "routine" && (
            <ul className="flex flex-wrap gap-1.5">
              {parsed.p.sections.map((s) => (
                <li key={s.sheet} className="rounded-full bg-primary-50 px-2.5 py-1 font-semibold text-primary-800">
                  {t("class.label")} {num(s.class)} {s.section} · {t("school.import.cellsN", { n: num(s.cells.length) })}
                </li>
              ))}
            </ul>
          )}
          {parsed.kind === "marks" && <p className="text-neutral-700">{t("school.import.marksSubjects", { list: parsed.p.subjects.join(", ") })}</p>}
          <p className="text-neutral-800">{t("school.import.found", { n: num(count) })}
            {problems.length > 0 && <span className="text-accent-700"> {t("school.roster.skipped", { lines: problems.map((l) => num(l)).join(", ") })}</span>}</p>
          {parsed.kind === "routine" && <p className="text-xs text-accent-700">{t("school.import.routineReplace")}</p>}
          <Button type="button" disabled={pending || count === 0} onClick={save}><Upload aria-hidden="true" className="h-4 w-4" />{t("school.import.save")}</Button>
        </div>
      )}
      {msg && <div role="status" className="space-y-1 rounded-[10px] bg-primary-50 p-3 text-sm text-primary-800">{msg}</div>}
    </div>
  );
}

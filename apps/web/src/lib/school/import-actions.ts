"use server";

import { revalidatePath } from "next/cache";
import { isUuid, normalizeBdPhone, type CalendarRowIn, type MarkIn, type MessageKey, type PaperRowIn, type RoutineSectionIn } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";

/** Both ways for every school list: one student by hand, and the Excel imports. */
export type ImportResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>([
  "school.error.notYours", "school.error.noYear", "school.error.group", "school.import.tooMany", "school.import.noPeriods",
  "school.roster.err.roll", "school.roster.err.name", "school.roster.err.phone", "school.roster.err.rollTaken", "school.roster.err.codeTaken",
]);
function fail(error: { hint?: string | null } | null): { ok: false; error: MessageKey } {
  const hint = error?.hint ?? "";
  if (!KNOWN.has(hint)) console.error("school import rpc failed", error);
  return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
}
const GROUPS = ["science", "commerce", "arts"];
const done = () => revalidatePath("/school", "layout");

export async function saveRosterRow(input: { id?: string | null; sectionId: string; roll: number; name: string; group?: string | null; phones: string[] }): Promise<ImportResult> {
  if (!isUuid(input.sectionId) || (input.id && !isUuid(input.id))) return { ok: false, error: "school.error.notYours" };
  const phones: string[] = [];
  for (const p of input.phones.map((x) => x.trim()).filter(Boolean)) {
    const n = normalizeBdPhone(p);
    if (!n) return { ok: false, error: "school.roster.err.phone" };
    phones.push(n);
  }
  const { error } = await (await createClient()).rpc("save_roster_row", {
    p_id: input.id || null, p_section: input.sectionId, p_roll: Math.trunc(input.roll), p_name: input.name,
    p_group: input.group && GROUPS.includes(input.group) ? input.group : null, p_phones: phones,
  });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export interface RoutineImportResult { sections: number; cells: number; missing_sections: string[]; unknown_teachers: string[]; no_period: number }
export async function importRoutine(sections: RoutineSectionIn[]): Promise<ImportResult<RoutineImportResult>> {
  const rows = sections.flatMap((s) => s.cells.map((c) => ({ class: s.class, section: s.section, ...c })));
  if (!rows.length) return { ok: false, error: "school.import.nothing" };
  const { data, error } = await (await createClient()).rpc("import_school_routine", { p_rows: rows });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as RoutineImportResult };
}

export interface CalendarImportResult { added: number; already: number; bad: number }
export async function importCalendar(rows: CalendarRowIn[]): Promise<ImportResult<CalendarImportResult>> {
  if (!rows.length) return { ok: false, error: "school.import.nothing" };
  const { data, error } = await (await createClient()).rpc("import_school_calendar", {
    p_rows: rows.map(({ title, starts, ends, kind }) => ({ title, starts, ends, kind })),
  });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as CalendarImportResult };
}

export interface PapersImportResult { added: number; bad: number; missing_sections: string[] }
export async function importPapers(examId: string, rows: PaperRowIn[]): Promise<ImportResult<PapersImportResult>> {
  if (!isUuid(examId)) return { ok: false, error: "school.error.notYours" };
  if (!rows.length) return { ok: false, error: "school.import.nothing" };
  const { data, error } = await (await createClient()).rpc("import_exam_papers", { p_exam: examId, p_rows: rows });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as PapersImportResult };
}

export interface MarksImportResult { saved: number; out_of_range: number; unknown_subjects: string[]; unknown_rolls: number[] }
export async function importMarks(examId: string, sectionId: string, marks: MarkIn[]): Promise<ImportResult<MarksImportResult>> {
  if (!isUuid(examId) || !isUuid(sectionId)) return { ok: false, error: "school.error.notYours" };
  if (!marks.length) return { ok: false, error: "school.import.nothing" };
  const { data, error } = await (await createClient()).rpc("import_exam_marks", { p_exam: examId, p_section: sectionId, p_rows: marks });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as MarksImportResult };
}

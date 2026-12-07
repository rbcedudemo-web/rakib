"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";

/** School LMS part 3: exams, the exam routine, marks and the GPA result sheet. */
export type ExamResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>([
  "school.error.notYours", "school.error.noYear", "school.error.exam", "school.error.grades",
  "school.error.subject", "school.error.fullMarks", "school.error.markRange", "school.error.examHasMarks", "school.error.group",
]);
function fail(error: { hint?: string | null } | null): { ok: false; error: MessageKey } {
  const hint = error?.hint ?? "";
  if (!KNOWN.has(hint)) console.error("school exam rpc failed", error);
  return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
}
const id = (v: string | null | undefined) => (v && isUuid(v) ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const done = () => revalidatePath("/school", "layout");

export interface GradeRow { letter: string; min_percent: number; point: number }
export async function saveGrades(rows: GradeRow[]): Promise<ExamResult<number>> {
  if (rows.length < 2 || rows.length > 12) return { ok: false, error: "school.error.grades" };
  for (const r of rows) {
    if (!r.letter.trim() || r.min_percent < 0 || r.min_percent > 100 || r.point < 0 || r.point > 5)
      return { ok: false, error: "school.error.grades" };
  }
  const { data, error } = await (await createClient()).rpc("save_school_grades", { p_rows: rows });
  if (error) return fail(error);
  done();
  return { ok: true, data: Number(data ?? 0) };
}

export async function saveExam(input: { id?: string | null; name: string; starts: string; ends: string }): Promise<ExamResult<string>> {
  if (!DATE.test(input.starts) || !DATE.test(input.ends) || input.ends < input.starts) return { ok: false, error: "school.error.exam" };
  const { data, error } = await (await createClient()).rpc("save_school_exam", {
    p_id: id(input.id), p_name: input.name, p_starts: input.starts, p_ends: input.ends,
  });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as string };
}

export async function publishExam(examId: string, published: boolean): Promise<ExamResult> {
  if (!isUuid(examId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("publish_school_exam", { p_id: examId, p_published: published });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export async function deleteExam(examId: string): Promise<ExamResult> {
  if (!isUuid(examId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("delete_school_exam", { p_id: examId });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export interface PaperInput {
  id?: string | null; examId: string; sectionId: string; subject: string;
  full?: number; pass?: number; onDate?: string | null; startsAt?: string | null; room?: string | null;
  /** for one group of a mixed class 9-10 section only */
  group?: "science" | "commerce" | "arts" | null;
}
export async function savePaper(input: PaperInput): Promise<ExamResult<string>> {
  if (!isUuid(input.examId) || !isUuid(input.sectionId)) return { ok: false, error: "school.error.notYours" };
  if (!input.subject.trim()) return { ok: false, error: "school.error.subject" };
  const full = input.full ?? 100;
  const pass = input.pass ?? 33;
  if (full < 1 || full > 200 || pass < 0 || pass > full) return { ok: false, error: "school.error.fullMarks" };
  const { data, error } = await (await createClient()).rpc("save_exam_paper", {
    p_id: id(input.id), p_exam: input.examId, p_section: input.sectionId, p_subject: input.subject,
    p_full: full, p_pass: pass,
    p_date: input.onDate && DATE.test(input.onDate) ? input.onDate : null,
    p_time: input.startsAt && TIME.test(input.startsAt) ? input.startsAt : null,
    p_room: input.room ?? null,
    p_group: input.group && ["science", "commerce", "arts"].includes(input.group) ? input.group : null,
  });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as string };
}

export async function deletePaper(paperId: string): Promise<ExamResult> {
  if (!isUuid(paperId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("delete_exam_paper", { p_id: paperId });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export async function saveMarks(paperId: string, marks: { roster_id: string; marks: number | null; absent: boolean }[]): Promise<ExamResult<number>> {
  if (!isUuid(paperId)) return { ok: false, error: "school.error.notYours" };
  const { data, error } = await (await createClient()).rpc("save_exam_marks", { p_paper: paperId, p_marks: marks });
  if (error) return fail(error);
  done();
  return { ok: true, data: Number(data ?? 0) };
}

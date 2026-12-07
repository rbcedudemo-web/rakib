"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";

/** School LMS part 4: the academic calendar, notices, syllabus, staff attendance and leave. */
export type LifeResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>([
  "school.error.notYours", "school.error.noYear", "school.error.calendar", "school.error.notice",
  "school.error.syllabus", "school.error.leave", "school.error.attendanceDate",
]);
function fail(error: { hint?: string | null } | null): { ok: false; error: MessageKey } {
  const hint = error?.hint ?? "";
  if (!KNOWN.has(hint)) console.error("school life rpc failed", error);
  return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
}
const id = (v: string | null | undefined) => (v && isUuid(v) ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const done = () => revalidatePath("/school", "layout");

export type CalendarKind = "holiday" | "exam" | "event";
export async function saveCalendar(input: { id?: string | null; title: string; starts: string; ends: string; kind: CalendarKind }): Promise<LifeResult<string>> {
  if (!DATE.test(input.starts) || !DATE.test(input.ends) || input.ends < input.starts || input.title.trim().length < 2)
    return { ok: false, error: "school.error.calendar" };
  const { data, error } = await (await createClient()).rpc("save_school_calendar", {
    p_id: id(input.id), p_title: input.title, p_starts: input.starts, p_ends: input.ends, p_kind: input.kind,
  });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as string };
}

export async function deleteCalendar(entryId: string): Promise<LifeResult> {
  if (!isUuid(entryId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("delete_school_calendar", { p_id: entryId });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export async function saveNotice(input: {
  id?: string | null; title: string; body: string; classId?: number | null; sectionId?: string | null;
  forStaff?: boolean; pinned?: boolean;
}): Promise<LifeResult<string>> {
  if (input.title.trim().length < 2 || !input.body.trim()) return { ok: false, error: "school.error.notice" };
  const { data, error } = await (await createClient()).rpc("save_school_notice", {
    p_id: id(input.id), p_title: input.title, p_body: input.body,
    p_class: input.classId ?? null, p_section: id(input.sectionId),
    p_staff: input.forStaff ?? false, p_pinned: input.pinned ?? false,
  });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as string };
}

export async function deleteNotice(noticeId: string): Promise<LifeResult> {
  if (!isUuid(noticeId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("delete_school_notice", { p_id: noticeId });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export async function saveSyllabus(sectionId: string, subject: string, chapters: { chapter: string; planned_on: string | null }[]): Promise<LifeResult<number>> {
  if (!isUuid(sectionId) || !subject.trim() || chapters.length === 0 || chapters.length > 100)
    return { ok: false, error: "school.error.syllabus" };
  const { data, error } = await (await createClient()).rpc("save_syllabus_plan", { p_section: sectionId, p_subject: subject, p_rows: chapters });
  if (error) return fail(error);
  done();
  return { ok: true, data: Number(data ?? 0) };
}

export async function markSyllabus(rowId: string, isDone: boolean, note = ""): Promise<LifeResult> {
  if (!isUuid(rowId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("mark_syllabus_done", { p_id: rowId, p_done: isDone, p_note: note || null });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export async function deleteSyllabusRow(rowId: string): Promise<LifeResult> {
  if (!isUuid(rowId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("delete_syllabus_row", { p_id: rowId });
  if (error) return fail(error);
  done();
  return { ok: true };
}

export type StaffStatus = "present" | "absent" | "late" | "leave";
export async function saveStaffAttendance(onDate: string | null, marks: { teacher_id: string; status: StaffStatus; note?: string }[]): Promise<LifeResult<number>> {
  if (onDate && !DATE.test(onDate)) return { ok: false, error: "school.error.attendanceDate" };
  const { data, error } = await (await createClient()).rpc("save_staff_attendance", { p_date: onDate, p_marks: marks });
  if (error) return fail(error);
  done();
  return { ok: true, data: Number(data ?? 0) };
}

export async function askLeave(starts: string, ends: string, reason: string): Promise<LifeResult<string>> {
  if (!DATE.test(starts) || !DATE.test(ends) || ends < starts || reason.trim().length < 2)
    return { ok: false, error: "school.error.leave" };
  const { data, error } = await (await createClient()).rpc("ask_leave", { p_starts: starts, p_ends: ends, p_reason: reason });
  if (error) return fail(error);
  done();
  return { ok: true, data: data as string };
}

export async function decideLeave(leaveId: string, approve: boolean): Promise<LifeResult> {
  if (!isUuid(leaveId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("decide_leave", { p_id: leaveId, p_approve: approve });
  if (error) return fail(error);
  done();
  return { ok: true };
}

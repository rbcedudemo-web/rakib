"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";

/** School LMS part 2: periods, the routine, substitutes and attendance. */
export type RoutineResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>([
  "school.error.notYours", "school.error.noYear", "school.error.teacher", "school.error.periods",
  "school.error.weekday", "school.error.period", "school.error.substDate", "school.error.substDay",
  "school.error.attendanceWho", "school.error.attendanceDate", "school.error.group", "school.error.shift",
]);
function fail(error: { hint?: string | null } | null): { ok: false; error: MessageKey } {
  const hint = error?.hint ?? "";
  if (!KNOWN.has(hint)) console.error("school routine rpc failed", error);
  return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
}
const id = (v: string | null | undefined) => (v && isUuid(v) ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A shift's own periods: "morning" (প্রভাতি), "day" (দিবা), or null for the shared set. */
export type Shift = "morning" | "day";
const shiftOf = (v: unknown): Shift | null => (v === "morning" || v === "day" ? v : null);

export async function seedPeriods(shift: Shift | null = null): Promise<RoutineResult> {
  const { error } = await (await createClient()).rpc("seed_school_periods", { p_shift: shiftOf(shift) });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

export interface PeriodInput { number: number; starts_at: string; ends_at: string; is_break: boolean; name?: string | null }
export async function savePeriods(rows: PeriodInput[], shift: Shift | null = null): Promise<RoutineResult> {
  if (!rows.length || rows.length > 12) return { ok: false, error: "school.error.periods" };
  const { error } = await (await createClient()).rpc("save_school_periods", { p_rows: rows, p_shift: shiftOf(shift) });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

export type GroupCode = "science" | "commerce" | "arts";
/** One line of a routine cell: group null = the whole section, else that group's line of a split period. */
export async function saveRoutineCell(input: { sectionId: string; weekday: number; periodId: string; subject: string; teacherId?: string | null; room?: string | null; group?: GroupCode | null }): Promise<RoutineResult<{ clash?: boolean }>> {
  if (input.group && !["science", "commerce", "arts"].includes(input.group)) return { ok: false, error: "school.error.group" };
  const { data, error } = await (await createClient()).rpc("save_routine_cell", {
    p_section: input.sectionId, p_weekday: input.weekday, p_period: input.periodId,
    p_subject: input.subject, p_teacher: id(input.teacherId), p_room: input.room ?? null, p_group: input.group ?? null,
  });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true, data: data as { clash?: boolean } };
}

/** Dragging one period onto another swaps the two. */
export async function swapRoutineCells(sectionId: string, from: { weekday: number; periodId: string }, to: { weekday: number; periodId: string }): Promise<RoutineResult> {
  const { error } = await (await createClient()).rpc("swap_routine_cells", {
    p_section: sectionId, p_from_day: from.weekday, p_from_period: from.periodId, p_to_day: to.weekday, p_to_period: to.periodId,
  });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

export interface FreeTeacher { id: string; name: string | null; busy: boolean }
export async function freeTeachers(routineId: string, onDate: string): Promise<RoutineResult<FreeTeacher[]>> {
  if (!isUuid(routineId) || !DATE.test(onDate)) return { ok: false, error: "school.error.notYours" };
  const { data, error } = await (await createClient()).rpc("free_teachers", { p_routine: routineId, p_date: onDate });
  if (error) return fail(error);
  return { ok: true, data: (data ?? []) as FreeTeacher[] };
}

export async function setSubstitute(routineId: string, onDate: string, teacherId: string | null, cancel = false, note = ""): Promise<RoutineResult<{ clash?: boolean }>> {
  if (!isUuid(routineId) || !DATE.test(onDate)) return { ok: false, error: "school.error.substDate" };
  const { data, error } = await (await createClient()).rpc("set_substitute", {
    p_routine: routineId, p_date: onDate, p_teacher: id(teacherId), p_cancel: cancel, p_note: note || null,
  });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true, data: data as { clash?: boolean } };
}

export type AttendanceStatus = "present" | "absent" | "late" | "leave";
export async function saveAttendance(sectionId: string, onDate: string, marks: { roster_id: string; status: AttendanceStatus }[]): Promise<RoutineResult<number>> {
  if (!isUuid(sectionId) || !DATE.test(onDate)) return { ok: false, error: "school.error.attendanceDate" };
  const { data, error } = await (await createClient()).rpc("save_attendance", { p_section: sectionId, p_date: onDate, p_marks: marks });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true, data: Number(data ?? 0) };
}

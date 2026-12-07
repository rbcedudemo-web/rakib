"use server";

import { revalidatePath } from "next/cache";
import { isUuid, normalizeBdPhone, type MessageKey } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";

/** School LMS part 1: year, sections, roster from Excel, students joining. */
export type FoundationResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>([
  "school.error.notYours", "school.error.notFound", "school.error.shift", "school.error.year", "school.error.noYear", "school.error.class",
  "school.error.section", "school.error.group", "school.error.teacher", "school.error.sectionExists",
  "school.error.sectionHasStudents", "school.error.rosterSize", "school.error.code", "school.error.codeTaken",
  "school.join.err.noSchool", "school.join.err.code", "school.join.err.class", "school.join.err.taken",
  "school.join.err.section", "school.join.err.roll", "school.join.err.gone",
]);
function fail(error: { hint?: string | null; message?: string } | null): { ok: false; error: MessageKey } {
  const hint = error?.hint ?? "";
  if (!KNOWN.has(hint)) console.error("school foundation rpc failed", error);
  return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
}
const id = (v: string | null | undefined) => (v && isUuid(v) ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// ------------------------------------------------------------ RBC admin ----
export async function setSchoolCode(schoolId: string, code: string): Promise<FoundationResult> {
  if (!isUuid(schoolId)) return { ok: false, error: "school.error.notFound" };
  const { error } = await (await createClient()).rpc("set_school_code", { p_id: schoolId, p_code: code });
  if (error) return fail(error);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// --------------------------------------------------- school: year, sections ----
export async function saveSchoolYear(name: string, starts: string, ends: string): Promise<FoundationResult> {
  if (!DATE.test(starts) || !DATE.test(ends)) return { ok: false, error: "school.error.year" };
  const { error } = await (await createClient()).rpc("save_school_year", { p_name: name, p_starts: starts, p_ends: ends });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

export async function saveSchoolSection(input: { id?: string | null; classId: number; name: string; group?: string | null; teacherId?: string | null }): Promise<FoundationResult> {
  const { error } = await (await createClient()).rpc("save_school_section", {
    p_id: id(input.id), p_class: input.classId, p_name: input.name, p_group: input.group || null, p_teacher: id(input.teacherId),
  });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

/** A section's shift: "morning" (প্রভাতি), "day" (দিবা) or none. Its routine moves to that shift's period times. */
export async function setSectionShift(sectionId: string, shift: string | null): Promise<FoundationResult> {
  if (!isUuid(sectionId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("set_section_shift", { p_section: sectionId, p_shift: shift === "morning" || shift === "day" ? shift : null });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

export async function deleteSchoolSection(sectionId: string): Promise<FoundationResult> {
  if (!isUuid(sectionId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("delete_school_section", { p_id: sectionId });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

// ------------------------------------------------------------- roster ----
export interface RosterInputRow { class: number; section: string; roll: number; name: string; code?: string; group?: string; shift?: string; phones: string[] }
export interface RosterImportResult { added: number; updated: number; sections_added: number; errors: { row: number; error: MessageKey }[] }

/** Rows from the Excel sheet (already read in the browser). Phone numbers are checked here too. */
export async function importRoster(rows: RosterInputRow[]): Promise<FoundationResult<RosterImportResult>> {
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 3000) return { ok: false, error: "school.error.rosterSize" };
  const clean = rows.map((r) => ({
    class: Number(r.class), section: String(r.section ?? "").trim(), roll: Number(r.roll), name: String(r.name ?? "").trim(),
    code: r.code ? String(r.code).trim() : "", group: r.group ? String(r.group) : "",
    // a number that is not a Bangladesh mobile is sent as typed, so the database lists that row as an error
    phones: (r.phones ?? []).map((p) => String(p).trim()).filter(Boolean).map((p) => normalizeBdPhone(p) ?? p),
  }));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_school_roster", { p_rows: clean });
  if (error) return fail(error);
  // the "শিফট" column: one line per section is enough
  const shifts = new Map<string, { class: number; section: string; shift: string }>();
  for (const r of rows) if (r.shift === "morning" || r.shift === "day") shifts.set(`${Number(r.class)}|${String(r.section).trim().toLowerCase()}`, { class: Number(r.class), section: String(r.section).trim(), shift: r.shift });
  if (shifts.size) {
    const { error: e2 } = await supabase.rpc("set_section_shifts", { p_rows: [...shifts.values()].slice(0, 200) });
    if (e2) console.error("school roster shifts failed", e2);
  }
  revalidatePath("/school", "layout");
  return { ok: true, data: data as RosterImportResult };
}

export async function deleteRosterRow(rowId: string): Promise<FoundationResult> {
  if (!isUuid(rowId)) return { ok: false, error: "school.error.notYours" };
  const { error } = await (await createClient()).rpc("delete_roster_row", { p_id: rowId });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

/** A student's own group in a mixed class 9-10 section. */
export async function setRosterGroup(rowId: string, group: string | null): Promise<FoundationResult> {
  if (!isUuid(rowId)) return { ok: false, error: "school.error.notYours" };
  if (group && !["science", "commerce", "arts"].includes(group)) return { ok: false, error: "school.error.group" };
  const { error } = await (await createClient()).rpc("set_roster_group", { p_id: rowId, p_group: group || null });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

// ------------------------------------------------------- join requests ----
export async function decideSchoolJoin(studentId: string, approve: boolean): Promise<FoundationResult> {
  if (!isUuid(studentId)) return { ok: false, error: "school.join.err.gone" };
  const { error } = await (await createClient()).rpc("decide_school_join", { p_student: studentId, p_approve: approve });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

/** Student: the school ID from the list (joins at once) or section + roll (the school approves). */
export async function requestSchoolMatch(input: { sectionId?: string | null; roll?: number | null; code?: string | null }): Promise<FoundationResult<{ status: string }>> {
  const { data, error } = await (await createClient()).rpc("request_school_match", {
    p_section: id(input.sectionId), p_roll: input.roll ?? null, p_code: input.code?.trim() || null,
  });
  if (error) return fail(error);
  revalidatePath("/me", "layout");
  return { ok: true, data: data as { status: string } };
}

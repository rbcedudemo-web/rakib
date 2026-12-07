"use server";

import { revalidatePath } from "next/cache";
import { isUuid, normalizeBdPhone, passwordProblem, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { internalEmailFor } from "@/lib/auth/demo-otp";

export type SchoolResult = { ok: true; id?: string } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>([
  "school.error.notFound", "school.error.name", "school.error.exists", "school.error.notYours", "school.error.closed",
  "school.error.empty", "school.error.tooLong", "school.error.marked", "school.error.class", "school.error.subject",
  "school.error.title", "school.error.total", "school.error.due", "school.error.marks", "exam.error.tooManyPhotos",
]);
function fail(error: { hint?: string | null } | null): SchoolResult {
  const hint = error?.hint ?? "";
  return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
}

// ------------------------------------------------------------ RBC admin ----
export async function saveSchool(input: { id?: string | null; name: string; district?: string; registered: boolean }): Promise<SchoolResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_school", {
    p_id: input.id && isUuid(input.id) ? input.id : null,
    p_name: input.name,
    p_district: input.district ?? null,
    p_registered: input.registered,
  });
  if (error) return fail(error);
  revalidatePath("/admin/schools");
  return { ok: true, id: data as string };
}

/**
 * Makes a school account for a mobile number: RBC admin adds a school admin (schoolId given);
 * a school admin adds a teacher of their own school. A number that is already a student with a
 * class, an RBC teacher or an admin is refused. They sign in like everyone else (code, then password).
 */
export async function addSchoolAccount(input: { schoolId?: string; name: string; phone: string }): Promise<SchoolResult> {
  const session = await getSession();
  const me = session?.profile;
  let role: "school_admin" | "school_teacher";
  let schoolId: string;
  if (me?.role === "admin" && input.schoolId && isUuid(input.schoolId)) {
    role = "school_admin";
    schoolId = input.schoolId;
  } else if (me?.role === "school_admin" && me.school_id) {
    role = "school_teacher";
    schoolId = me.school_id;
  } else return { ok: false, error: "admin.error.notAllowed" };

  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "admin.teachers.error.name" };
  const phone = normalizeBdPhone(input.phone);
  if (!phone) return { ok: false, error: "admin.teachers.error.phone" };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, error: "admin.teachers.error.key" };

  const r = await upsertSchoolAccount(createAdminClient(), role, schoolId, name, phone);
  if (!r.ok) return r;
  const id = r.id!;
  revalidatePath("/admin/schools");
  revalidatePath("/school/teachers");
  return { ok: true, id };
}

type Admin = ReturnType<typeof createAdminClient>;
/**
 * Makes or updates one school account. A number that is the school admin of this
 * school is never turned into a teacher. An optional first password is set only on a
 * new account, never over a password someone already chose.
 */
async function upsertSchoolAccount(admin: Admin, role: "school_admin" | "school_teacher", schoolId: string, name: string, phone: string, password?: string): Promise<SchoolResult> {
  const { data: existing, error: findError } = await admin.from("profiles").select("id, role, enrolled_at, school_id")
    .eq("phone", phone).maybeSingle<{ id: string; role: string; enrolled_at: string | null; school_id: string | null }>();
  if (findError) {
    console.error("add school account: lookup failed", findError);
    return { ok: false, error: "school.error.server" };
  }
  let id: string;
  if (existing) {
    if (existing.role === "admin" || existing.role === "teacher") return { ok: false, error: "admin.teachers.error.exists" };
    if (existing.role === "student" && existing.enrolled_at) return { ok: false, error: "admin.teachers.error.student" };
    if (existing.role.startsWith("school_") && existing.school_id && existing.school_id !== schoolId) return { ok: false, error: "school.error.otherSchool" };
    if (role === "school_teacher" && existing.role === "school_admin") return { ok: false, error: "school.teachers.error.isAdmin" };
    const { error: authError } = await admin.auth.admin.updateUserById(existing.id, {
      app_metadata: { role }, user_metadata: { full_name: name },
    });
    const { error: profileError } = await admin.from("profiles").update({ role, full_name: name, is_active: true, school_id: schoolId }).eq("id", existing.id);
    if (authError || profileError) {
      console.error("add school account: update failed", authError ?? profileError);
      return { ok: false, error: "school.error.server" };
    }
    id = existing.id;
  } else {
    const { data: created, error } = await admin.auth.admin.createUser({
      phone, email: internalEmailFor(phone), phone_confirm: true, email_confirm: true,
      app_metadata: { role }, user_metadata: { full_name: name }, ...(password ? { password } : {}),
    });
    if (error || !created.user) {
      console.error("add school account failed", error);
      return { ok: false, error: "school.error.server" };
    }
    id = created.user.id;
    await admin.from("profiles").update({ role, full_name: name, school_id: schoolId }).eq("id", id);
  }
  return { ok: true, id };
}

export interface TeacherImportInput { line: number; name: string; phone: string; password?: string }
export interface TeacherImportResult { added: number; problems: { line: number; error: MessageKey }[] }
/**
 * School admin: many teachers at once from the Excel list. Each row is made like a
 * single "add teacher"; a row that fails is reported and the others still go in.
 * A password in the file is used only if it is strong enough; otherwise the teacher
 * sets one with a code on first login.
 */
export async function importTeachers(rows: TeacherImportInput[]): Promise<{ ok: true; data: TeacherImportResult } | { ok: false; error: MessageKey }> {
  const me = (await getSession())?.profile;
  if (me?.role !== "school_admin" || !me.school_id) return { ok: false, error: "admin.error.notAllowed" };
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "school.teachers.import.empty" };
  if (rows.length > 100) return { ok: false, error: "school.teachers.import.tooMany" };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, error: "admin.teachers.error.key" };
  const admin = createAdminClient();
  const out: TeacherImportResult = { added: 0, problems: [] };
  for (const r of rows) {
    const line = Number(r.line) || 0;
    const name = String(r.name ?? "").trim().slice(0, 120);
    const phone = normalizeBdPhone(String(r.phone ?? ""));
    if (!name) { out.problems.push({ line, error: "admin.teachers.error.name" }); continue; }
    if (!phone) { out.problems.push({ line, error: "admin.teachers.error.phone" }); continue; }
    const pw = r.password && !passwordProblem(r.password) ? r.password : undefined;
    const res = await upsertSchoolAccount(admin, "school_teacher", me.school_id, name, phone, pw);
    if (res.ok) out.added += 1; else out.problems.push({ line, error: res.error });
  }
  revalidatePath("/school/teachers");
  return { ok: true, data: out };
}

/** Switch a school account off or on (RBC admin: any school account; school admin: own teachers). */
export async function setSchoolAccountActive(userId: string, active: boolean): Promise<SchoolResult> {
  if (!isUuid(userId)) return { ok: false, error: "admin.error.notAllowed" };
  const session = await getSession();
  const me = session?.profile;
  if (!me || (me.role !== "admin" && me.role !== "school_admin")) return { ok: false, error: "admin.error.notAllowed" };
  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("role, school_id").eq("id", userId).maybeSingle<{ role: string; school_id: string | null }>();
  const allowed = target && (me.role === "admin"
    ? target.role.startsWith("school_")
    : target.role === "school_teacher" && target.school_id === me.school_id);
  if (!allowed) return { ok: false, error: "admin.error.notAllowed" };
  const { error } = await admin.from("profiles").update({ is_active: active }).eq("id", userId);
  if (error) return { ok: false, error: "school.error.server" };
  revalidatePath("/admin/schools");
  revalidatePath("/school/teachers");
  return { ok: true };
}

// ------------------------------------------------- school admin / teacher ----
export async function saveHomework(input: {
  id?: string | null; classId: number; subject: string; title: string; instructions: string; total: number; due: string;
}): Promise<SchoolResult> {
  const due = new Date(input.due);
  if (Number.isNaN(due.getTime())) return { ok: false, error: "school.error.due" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_homework", {
    p_id: input.id && isUuid(input.id) ? input.id : null,
    p_class: input.classId,
    p_subject: input.subject,
    p_title: input.title,
    p_instructions: input.instructions,
    p_total: input.total,
    p_due: due.toISOString(),
  });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true, id: data as string };
}

export async function deleteHomework(id: string): Promise<SchoolResult> {
  if (!isUuid(id)) return { ok: false, error: "school.error.notYours" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_homework", { p_id: id });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

export async function markHomework(submissionId: string, marks: number, feedback: string): Promise<SchoolResult> {
  if (!isUuid(submissionId) || !Number.isFinite(marks)) return { ok: false, error: "school.error.marks" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_homework", { p_submission_id: submissionId, p_marks: marks, p_feedback: feedback });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

// -------------------------------------------------------------- student ----
/** schoolId: a school from the list; null with a typed name for "Others". */
export async function setMySchool(schoolId: string | null, name: string): Promise<SchoolResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_my_school", { p_school_id: schoolId && isUuid(schoolId) ? schoolId : null, p_name: name });
  if (error) return fail(error);
  revalidatePath("/me");
  revalidatePath("/me/settings");
  revalidatePath("/me/school");
  return { ok: true };
}

export async function submitHomework(homeworkId: string, text: string, paths: string[]): Promise<SchoolResult> {
  if (!isUuid(homeworkId)) return { ok: false, error: "school.error.notYours" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_homework", { p_homework_id: homeworkId, p_text: text, p_paths: paths.slice(0, 4) });
  if (error) return fail(error);
  revalidatePath("/me/school");
  return { ok: true };
}

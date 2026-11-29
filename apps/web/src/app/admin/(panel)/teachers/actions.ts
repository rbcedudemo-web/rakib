"use server";

import { revalidatePath } from "next/cache";
import { isUuid, normalizeBdPhone, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { internalEmailFor } from "@/lib/auth/demo-otp";

export type TeacherResult = { ok: true } | { ok: false; error: MessageKey };

async function adminOnly() {
  const session = await getSession();
  return session?.profile.role === "admin" ? session : null;
}

const cleanIds = (ids: string[]) => [...new Set(ids.filter(isUuid))].slice(0, 40);

/**
 * Creates a teacher account for a mobile number, or turns an existing number into a teacher
 * when that is safe: an earlier teacher (updated and switched on again) or a number that only
 * signed in once and never finished the student form (no class, no exams).
 * The teacher signs in like a student, with the demo code.
 */
export async function addTeacher(input: { name: string; phone: string; subjectIds: string[] }): Promise<TeacherResult> {
  if (!(await adminOnly())) return { ok: false, error: "admin.error.notAllowed" };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "admin.teachers.error.name" };
  const phone = normalizeBdPhone(input.phone);
  if (!phone) return { ok: false, error: "admin.teachers.error.phone" };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("add teacher: SUPABASE_SERVICE_ROLE_KEY is not set for this deployment");
    return { ok: false, error: "admin.teachers.error.key" };
  }

  const admin = createAdminClient();
  const { data: existing, error: findError } = await admin
    .from("profiles")
    .select("id, role, enrolled_at")
    .eq("phone", phone)
    .maybeSingle<{ id: string; role: string; enrolled_at: string | null }>();
  if (findError) {
    console.error("add teacher: profile lookup failed", findError);
    return { ok: false, error: "admin.teachers.error.server" };
  }

  let teacherId: string;
  if (existing) {
    if (existing.role === "admin") return { ok: false, error: "admin.teachers.error.exists" };
    if (existing.role === "student") {
      if (existing.enrolled_at) return { ok: false, error: "admin.teachers.error.student" };
      const { count } = await admin.from("exam_attempts").select("id", { count: "exact", head: true }).eq("student_id", existing.id);
      if (count) return { ok: false, error: "admin.teachers.error.student" };
    }
    const { error: authError } = await admin.auth.admin.updateUserById(existing.id, {
      app_metadata: { role: "teacher" },
      user_metadata: { full_name: name },
    });
    const { error: profileError } = await admin
      .from("profiles")
      .update({ role: "teacher", full_name: name, is_active: true })
      .eq("id", existing.id);
    if (authError || profileError) {
      console.error("add teacher: could not change the existing account", authError ?? profileError);
      return { ok: false, error: "admin.teachers.error.server" };
    }
    teacherId = existing.id;
  } else {
    const { data: created, error } = await admin.auth.admin.createUser({
      phone,
      email: internalEmailFor(phone),
      phone_confirm: true,
      email_confirm: true,
      app_metadata: { role: "teacher" },
      user_metadata: { full_name: name },
    });
    if (error || !created.user) {
      console.error("add teacher failed", error);
      return { ok: false, error: "admin.teachers.error.server" };
    }
    teacherId = created.user.id;
    // The profile is made by a database trigger; make sure name and role are right even if it ran differently.
    await admin.from("profiles").update({ role: "teacher", full_name: name }).eq("id", teacherId);
  }

  const ids = cleanIds(input.subjectIds);
  if (ids.length) {
    const { error: subjectError } = await admin
      .from("teacher_subjects")
      .upsert(ids.map((subject_id) => ({ teacher_id: teacherId, subject_id })), { onConflict: "teacher_id,subject_id", ignoreDuplicates: true });
    if (subjectError) {
      console.error("teacher subjects failed", subjectError);
      return { ok: false, error: "admin.teachers.error.subjects" };
    }
  }
  revalidatePath("/admin/teachers");
  revalidatePath("/admin");
  return { ok: true };
}

export async function setTeacherSubjects(teacherId: string, subjectIds: string[]): Promise<TeacherResult> {
  if (!(await adminOnly()) || !isUuid(teacherId)) return { ok: false, error: "admin.error.notAllowed" };
  const supabase = await createClient();
  const ids = cleanIds(subjectIds);
  const { error: delError } = await supabase.from("teacher_subjects").delete().eq("teacher_id", teacherId);
  if (delError) return { ok: false, error: "admin.form.saveFailed" };
  if (ids.length) {
    const { error } = await supabase.from("teacher_subjects").insert(ids.map((subject_id) => ({ teacher_id: teacherId, subject_id })));
    if (error) return { ok: false, error: "admin.form.saveFailed" };
  }
  revalidatePath("/admin/teachers");
  return { ok: true };
}

export async function setTeacherActive(teacherId: string, active: boolean): Promise<TeacherResult> {
  if (!(await adminOnly()) || !isUuid(teacherId)) return { ok: false, error: "admin.error.notAllowed" };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ is_active: active }).eq("id", teacherId).eq("role", "teacher");
  if (error) return { ok: false, error: "admin.form.saveFailed" };
  revalidatePath("/admin/teachers");
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { isUuid, parseLoginId, passwordProblem, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { internalEmailFor } from "@/lib/auth/demo-otp";

export type AdminResult = { ok: true; n?: number } | { ok: false; error: MessageKey };

const KNOWN = new Set(["admin.students.error.notFound", "admin.settings.error.value", "admin.settings.error.price"]);
function fail(error: { hint?: string | null } | null, fallback: MessageKey = "admin.form.saveFailed"): AdminResult {
  const hint = error?.hint ?? "";
  return { ok: false, error: (KNOWN.has(hint) ? hint : fallback) as MessageKey };
}

async function isAdmin() {
  const session = await getSession();
  return session?.profile.role === "admin";
}

/** Switches a student's account off (they are signed out of every device) or on again. */
export async function setStudentActive(studentId: string, active: boolean): Promise<AdminResult> {
  if (!(await isAdmin()) || !isUuid(studentId)) return { ok: false, error: "admin.error.notAllowed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_student_active", { p_id: studentId, p_active: active });
  if (error) return fail(error);
  revalidatePath("/admin/students");
  return { ok: true };
}

/** Signs a student out of all devices, e.g. after a lost phone. They can sign in again. */
export async function clearStudentDevices(studentId: string): Promise<AdminResult> {
  if (!(await isAdmin()) || !isUuid(studentId)) return { ok: false, error: "admin.error.notAllowed" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_clear_devices", { p_id: studentId });
  if (error) return fail(error);
  revalidatePath("/admin/students");
  return { ok: true, n: Number(data) || 0 };
}

/** Saves the settings and package prices; the database checks every value against its limits. */
export async function saveSettings(values: Record<string, boolean | number>, prices: Record<string, number>): Promise<AdminResult> {
  if (!(await isAdmin())) return { ok: false, error: "admin.error.notAllowed" };
  const cleanPrices = Object.fromEntries(Object.entries(prices).filter(([id]) => isUuid(id)));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_settings", { p_values: values, p_prices: cleanPrices });
  if (error) return fail(error);
  revalidatePath("/admin/settings");
  revalidatePath("/me", "layout");
  return { ok: true };
}

/**
 * Investor demo: the admin makes a student login (name + mobile or email + password).
 * With "invite only" on, these are the only new accounts that can sign in. The student
 * picks class and version on the first sign-in, as usual.
 */
export async function addStudentLogin(input: { name: string; id: string; password: string }): Promise<AdminResult> {
  if (!(await isAdmin())) return { ok: false, error: "admin.error.notAllowed" };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "admin.students.add.error.name" };
  const id = parseLoginId(input.id);
  if (!id) return { ok: false, error: "login.error.id" };
  const problem = passwordProblem(input.password);
  if (problem) return { ok: false, error: `login.error.pw.${problem}` as MessageKey };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, error: "admin.teachers.error.key" };
  const admin = createAdminClient();
  const { data: same } = await admin.from("profiles").select("id")
    .eq(id.kind === "phone" ? "phone" : "email", id.value).maybeSingle<{ id: string }>();
  if (same) return { ok: false, error: "admin.students.add.error.exists" };
  const { data, error } = await admin.auth.admin.createUser({
    ...(id.kind === "phone" ? { phone: id.value, phone_confirm: true, email: internalEmailFor(id.value) } : { email: id.value }),
    email_confirm: true,
    password: input.password,
    app_metadata: { role: "student" },
    user_metadata: { full_name: name },
  });
  if (error || !data.user) {
    console.error("add student login failed", error);
    return { ok: false, error: /already|exists|registered/i.test(error?.message ?? "") ? "admin.students.add.error.exists" : "admin.teachers.error.server" };
  }
  // the profile is made by a database trigger; make sure the name is there
  await admin.from("profiles").update({ full_name: name }).eq("id", data.user.id);
  revalidatePath("/admin/students");
  return { ok: true };
}

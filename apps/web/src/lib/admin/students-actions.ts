"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";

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

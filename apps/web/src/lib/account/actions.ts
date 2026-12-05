"use server";

import { revalidatePath } from "next/cache";
import { passwordProblem, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";

export type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: MessageKey };

function hintOr(error: { hint?: string | null } | null, prefix: string, fallback: MessageKey): MessageKey {
  const h = error?.hint ?? "";
  return h.startsWith(prefix) ? (h as MessageKey) : fallback;
}

/** UI-only payment: switches the package on for 30 days. No money is taken in the demo. */
export async function demoBuy(kind: "subjects" | "live" | "ssc_prep" | "hsc_prep"): Promise<ActionResult<{ ends_on: string }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("demo_buy", { p_kind: kind });
  if (error) {
    if (!error.hint) console.error("demo_buy failed", error);
    return { ok: false, error: hintOr(error, "pay.error.", "pay.error.failed") };
  }
  revalidatePath("/me");
  revalidatePath("/me/subscription");
  return { ok: true, data: data as { ends_on: string } };
}

export type ClassRequestResult =
  | { ok: true; status: "pending" | "same" | "warning" | "blocked"; triesLeft?: number; blockedUntil?: string }
  | { ok: false; error: MessageKey };

export async function requestClassChange(input: { classId: number; version: string; group: string | null }): Promise<ClassRequestResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_class_change", {
    p_class: input.classId, p_version: input.version, p_group: input.classId >= 9 ? input.group : null,
  });
  if (error) {
    if (!error.hint) console.error("request_class_change failed", error);
    return { ok: false, error: hintOr(error, "class.error.", "class.error.failed") };
  }
  const r = data as { status: "pending" | "same" | "warning" | "blocked"; tries_left?: number; blocked_until?: string };
  revalidatePath("/me/settings");
  return { ok: true, status: r.status, triesLeft: r.tries_left, blockedUntil: r.blocked_until };
}

export async function saveSchool(name: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "account.error.failed" };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ school_name: name.trim().slice(0, 150) || null }).eq("id", session.user.id);
  if (error) return { ok: false, error: "account.error.failed" };
  revalidatePath("/me");
  revalidatePath("/me/settings");
  return { ok: true };
}

export async function changePassword(password: string, confirm: string): Promise<ActionResult> {
  const problem = passwordProblem(password, confirm);
  if (problem) return { ok: false, error: `login.error.pw.${problem}` as MessageKey };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: "account.error.failed" };
  return { ok: true };
}

export async function removeDevice(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("user_devices").delete().eq("id", id);
  if (error) return { ok: false, error: "account.error.failed" };
  revalidatePath("/me/settings");
  return { ok: true };
}

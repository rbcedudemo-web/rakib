"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";

export type SiteResult = { ok: true } | { ok: false; error: MessageKey };

const KNOWN = new Set([
  "admin.site.error.value", "admin.site.error.link", "admin.site.error.email",
  "contact.error.name", "contact.error.message", "contact.error.phone", "contact.error.tooMany",
]);
function fail(error: { hint?: string | null } | null, fallback: MessageKey): SiteResult {
  const hint = error?.hint ?? "";
  return { ok: false, error: (KNOWN.has(hint) ? hint : fallback) as MessageKey };
}
async function isAdmin() {
  return (await getSession())?.profile.role === "admin";
}

export async function saveSiteContent(values: Record<string, string>): Promise<SiteResult> {
  if (!(await isAdmin())) return { ok: false, error: "admin.error.notAllowed" };
  const clean = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v ?? "").slice(0, 20000)]));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_site_content", { p_values: clean });
  if (error) return fail(error, "admin.form.saveFailed");
  for (const p of ["/terms", "/contact", "/community", "/admin/site"]) revalidatePath(p);
  return { ok: true };
}

export async function sendContactMessage(input: { name: string; phone: string; message: string }): Promise<SiteResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_contact_message", {
    p_name: input.name.slice(0, 120), p_phone: input.phone.slice(0, 30), p_message: input.message.slice(0, 2000),
  });
  if (error) return fail(error, "contact.error.server");
  revalidatePath("/admin/messages");
  return { ok: true };
}

export async function markMessage(id: string, read: boolean): Promise<SiteResult> {
  if (!(await isAdmin()) || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_mark_message", { p_id: id, p_read: read });
  if (error) return fail(error, "admin.form.saveFailed");
  revalidatePath("/admin/messages");
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";

export async function decideClassRequest(id: string, approve: boolean, note: string): Promise<{ ok: true } | { ok: false; error: MessageKey }> {
  if (!isUuid(id)) return { ok: false, error: "class.error.failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_class_change", { p_id: id, p_approve: approve, p_note: note.trim().slice(0, 300) || null });
  if (error) {
    if (!error.hint?.startsWith("class.error.")) console.error("decide_class_change failed", error);
    return { ok: false, error: (error.hint?.startsWith("class.error.") ? error.hint : "class.error.failed") as MessageKey };
  }
  revalidatePath("/admin/class-requests");
  revalidatePath("/admin");
  return { ok: true };
}

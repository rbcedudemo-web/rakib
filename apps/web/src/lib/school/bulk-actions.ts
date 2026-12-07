"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Tick several lines and act on them together (school portal). */
export type BulkKind = "teachers" | "roster" | "calendar" | "notice" | "paper";
export type BulkAction = "delete" | "off" | "on";
export type BulkResult = { ok: true; done: number; failed: number } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>(["school.error.notYours", "school.import.tooMany"]);
const MAX = 600;

export async function bulkAct(kind: BulkKind, action: BulkAction, ids: string[]): Promise<BulkResult> {
  const list = [...new Set(ids)].filter(isUuid);
  if (list.length === 0) return { ok: false, error: "school.bulk.none" };
  if (list.length > MAX) return { ok: false, error: "school.import.tooMany" };
  if (kind === "teachers") return teachers(action, list);
  if (action !== "delete") return { ok: false, error: "admin.error.notAllowed" };
  const { data, error } = await (await createClient()).rpc("school_bulk_delete", {
    p_kind: kind === "roster" ? "roster" : kind, p_ids: list,
  });
  if (error) {
    const hint = error.hint ?? "";
    if (!KNOWN.has(hint)) console.error("bulk delete failed", error);
    return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
  }
  revalidatePath("/school", "layout");
  return { ok: true, done: Number(data ?? 0), failed: 0 };
}

/**
 * Teachers are sign-in accounts: switch off/on, or delete for good (the login goes; homework,
 * marks and routine lines they made stay with the school, without their name).
 */
async function teachers(action: BulkAction, ids: string[]): Promise<BulkResult> {
  const me = (await getSession())?.profile;
  if (!me || me.role !== "school_admin" || !me.school_id) return { ok: false, error: "admin.error.notAllowed" };
  const admin = createAdminClient();
  const { data: targets } = await admin.from("profiles").select("id").in("id", ids)
    .eq("role", "school_teacher").eq("school_id", me.school_id);
  const ok = (targets ?? []).map((x: { id: string }) => x.id).filter((id) => id !== me.id);
  let done = 0;
  if (action === "delete") {
    for (const id of ok) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) console.error("delete teacher failed", id, error.message); else done++;
    }
  } else if (ok.length) {
    const { error, count } = await admin.from("profiles").update({ is_active: action === "on" }, { count: "exact" }).in("id", ok);
    if (error) return { ok: false, error: "school.error.server" };
    done = count ?? ok.length;
  }
  revalidatePath("/school", "layout");
  return { ok: true, done, failed: ids.length - done };
}

/** Empty one section's whole week of routine (school admin). */
export async function clearRoutineWeek(sectionId: string): Promise<BulkResult> {
  if (!isUuid(sectionId)) return { ok: false, error: "school.error.notYours" };
  const { data, error } = await (await createClient()).rpc("clear_routine_week", { p_section: sectionId });
  if (error) return { ok: false, error: (error.hint === "school.error.notYours" ? error.hint : "school.error.server") as MessageKey };
  revalidatePath("/school", "layout");
  return { ok: true, done: Number(data ?? 0), failed: 0 };
}

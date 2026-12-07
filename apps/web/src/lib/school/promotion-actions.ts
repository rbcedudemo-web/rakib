"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";

export type PromoResult = { ok: true; data: { moved: number; held: number; finished: number } } | { ok: false; error: MessageKey };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One click: the new year becomes current and the list moves up a class. */
export async function promoteSchool(name: string, starts: string, ends: string, hold: string[]): Promise<PromoResult> {
  if (name.trim().length < 2 || !DATE.test(starts) || !DATE.test(ends) || ends <= starts) return { ok: false, error: "school.error.promoteYear" };
  const { data, error } = await (await createClient()).rpc("promote_school_year", {
    p_name: name, p_starts: starts, p_ends: ends, p_hold: hold.filter(isUuid),
  });
  if (error) {
    const hint = error.hint ?? "";
    if (hint === "school.error.promoteYear" || hint === "school.error.noYear") return { ok: false, error: hint as MessageKey };
    console.error("promotion failed", error);
    return { ok: false, error: "school.error.server" };
  }
  revalidatePath("/school", "layout");
  const d = data as { moved: number; held: number; finished: number };
  return { ok: true, data: { moved: Number(d.moved), held: Number(d.held), finished: Number(d.finished) } };
}

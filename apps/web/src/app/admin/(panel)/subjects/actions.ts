"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { CLASS_LEVELS, GROUPS, needsGroup, VERSIONS, type ClassLevel, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";

export type AddSubjectResult = { ok: true } | { ok: false; error: MessageKey };

/** Admin adds a subject to one class + version (e.g. Arabic subjects for Madrasa). */
export async function addSubject(input: { classId: number; version: string; group: string; nameBn: string; nameEn: string }): Promise<AddSubjectResult> {
  const session = await getSession();
  if (session?.profile.role !== "admin") return { ok: false, error: "admin.error.notAllowed" };
  const nameBn = input.nameBn.trim().slice(0, 100);
  const nameEn = input.nameEn.trim().slice(0, 100);
  if (!nameBn) return { ok: false, error: "admin.subjects.error.name" };
  if (!(CLASS_LEVELS as readonly number[]).includes(input.classId) || !(VERSIONS as readonly string[]).includes(input.version))
    return { ok: false, error: "admin.subjects.error.failed" };
  const group = needsGroup(input.classId as ClassLevel) && (GROUPS as readonly string[]).includes(input.group) ? input.group : null;

  const supabase = await createClient();
  const { data: same } = await supabase
    .from("subjects")
    .select("id, name_bn, sort")
    .eq("class_id", input.classId)
    .eq("version", input.version);
  if ((same ?? []).some((s) => s.name_bn.trim() === nameBn)) return { ok: false, error: "admin.subjects.error.exists" };
  const sort = Math.max(0, ...(same ?? []).map((s) => Number(s.sort) || 0)) + 1;

  const { error } = await supabase.from("subjects").insert({
    class_id: input.classId,
    version: input.version,
    group_code: group,
    code: `custom-${randomBytes(4).toString("hex")}`,
    name_bn: nameBn,
    name_en: nameEn || nameBn,
    sort,
  });
  if (error) {
    console.error("add subject failed", error);
    return { ok: false, error: "admin.subjects.error.failed" };
  }
  revalidatePath("/admin/subjects");
  revalidatePath("/admin/lessons");
  revalidatePath("/me");
  return { ok: true };
}

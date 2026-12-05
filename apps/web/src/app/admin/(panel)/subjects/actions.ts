"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { CLASS_LEVELS, GROUPS, isUuid, needsGroup, VERSIONS, type ClassLevel, type MessageKey } from "@rupshi/shared";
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

async function adminSupabase() {
  const session = await getSession();
  return session?.profile.role === "admin" ? await createClient() : null;
}

function refresh() {
  revalidatePath("/admin/subjects");
  revalidatePath("/admin/lessons");
  revalidatePath("/me");
}

/** Rename a subject or change its group. */
export async function updateSubject(id: string, input: { nameBn: string; nameEn: string; group: string }): Promise<AddSubjectResult> {
  const supabase = await adminSupabase();
  if (!supabase || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  const nameBn = input.nameBn.trim().slice(0, 100);
  const nameEn = input.nameEn.trim().slice(0, 100);
  if (!nameBn) return { ok: false, error: "admin.subjects.error.name" };
  const { data: row } = await supabase.from("subjects").select("class_id, version").eq("id", id).maybeSingle();
  if (!row) return { ok: false, error: "admin.subjects.error.failed" };
  const { data: same } = await supabase.from("subjects").select("id, name_bn").eq("class_id", row.class_id).eq("version", row.version);
  if ((same ?? []).some((s) => s.id !== id && s.name_bn.trim() === nameBn)) return { ok: false, error: "admin.subjects.error.exists" };
  const group = needsGroup(row.class_id as ClassLevel) && (GROUPS as readonly string[]).includes(input.group) ? input.group : null;
  const { error } = await supabase.from("subjects").update({ name_bn: nameBn, name_en: nameEn || nameBn, group_code: group }).eq("id", id);
  if (error) {
    console.error("update subject failed", error);
    return { ok: false, error: "admin.subjects.error.failed" };
  }
  refresh();
  return { ok: true };
}

/** Delete a subject that has no lessons yet. A subject with lessons is only turned off, so no student's work is lost. */
export async function deleteSubject(id: string): Promise<AddSubjectResult> {
  const supabase = await adminSupabase();
  if (!supabase || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  const { count } = await supabase.from("lessons").select("id", { count: "exact", head: true }).eq("subject_id", id);
  if ((count ?? 0) > 0) return { ok: false, error: "admin.subjects.error.hasLessons" };
  const { error } = await supabase.from("subjects").delete().eq("id", id);
  if (error) {
    console.error("delete subject failed", error);
    return { ok: false, error: "admin.subjects.error.failed" };
  }
  refresh();
  return { ok: true };
}

/** Move a subject one place up or down in its class + version list. */
export async function moveSubject(id: string, dir: "up" | "down"): Promise<AddSubjectResult> {
  const supabase = await adminSupabase();
  if (!supabase || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  const { data: row } = await supabase.from("subjects").select("class_id, version").eq("id", id).maybeSingle();
  if (!row) return { ok: false, error: "admin.subjects.error.failed" };
  const { data: list } = await supabase.from("subjects").select("id, sort, name_bn")
    .eq("class_id", row.class_id).eq("version", row.version).order("sort").order("name_bn");
  const ids = (list ?? []).map((s) => s.id as string);
  const i = ids.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  // Renumber the whole list 1, 2, 3 … so equal old numbers cannot get in the way.
  const results = await Promise.all(
    ids.map((sid, n) => (list!.find((s) => s.id === sid)!.sort === n + 1 ? null : supabase.from("subjects").update({ sort: n + 1 }).eq("id", sid))),
  );
  const failed = results.find((r) => r?.error);
  if (failed?.error) {
    console.error("move subject failed", failed.error);
    return { ok: false, error: "admin.subjects.error.failed" };
  }
  refresh();
  return { ok: true };
}

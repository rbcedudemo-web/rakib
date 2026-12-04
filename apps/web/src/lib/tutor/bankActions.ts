"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";

export type BankResult = { ok: true } | { ok: false; error: MessageKey };

const clean = (s: string, max: number) => s.trim().slice(0, max);

async function staffClient() {
  const session = await getSession();
  if (!session || session.profile.role === "student") return null;
  return { supabase: await createClient(), userId: session.user.id };
}

function done(lessonId: string): BankResult {
  revalidatePath(`/admin/tutor/${lessonId}`);
  revalidatePath(`/teacher/tutor/${lessonId}`);
  revalidatePath("/admin/tutor");
  revalidatePath("/teacher/tutor");
  return { ok: true };
}

/** A teacher writes a question and its answer into the lesson's bank (approved straight away). */
export async function addBankEntry(lessonId: string, question: string, answer: string): Promise<BankResult> {
  const ctx = await staffClient();
  if (!ctx || !isUuid(lessonId)) return { ok: false, error: "bank.error.notAllowed" };
  const q = clean(question, 1000);
  const a = clean(answer, 6000);
  if (q.length < 2 || a.length < 1) return { ok: false, error: "bank.error.empty" };
  const { error } = await ctx.supabase.from("lesson_qa").insert({
    lesson_id: lessonId, question: q, answer: a, source: "teacher", approved: true, created_by: ctx.userId, approved_by: ctx.userId,
  });
  if (error) {
    console.error("addBankEntry failed", error);
    return { ok: false, error: "bank.error.notAllowed" };
  }
  return done(lessonId);
}

/** Edit and/or approve an entry. Approving an AI answer lets the tutor reuse it for similar questions. */
export async function updateBankEntry(lessonId: string, id: string, patch: { question?: string; answer?: string; approved?: boolean }): Promise<BankResult> {
  const ctx = await staffClient();
  if (!ctx || !isUuid(lessonId) || !isUuid(id)) return { ok: false, error: "bank.error.notAllowed" };
  const row: Record<string, unknown> = {};
  if (patch.question !== undefined) row.question = clean(patch.question, 1000);
  if (patch.answer !== undefined) row.answer = clean(patch.answer, 6000);
  if ((row.question as string | undefined)?.length === 0 || (row.answer as string | undefined)?.length === 0)
    return { ok: false, error: "bank.error.empty" };
  if (patch.approved !== undefined) {
    row.approved = patch.approved;
    row.approved_by = patch.approved ? ctx.userId : null;
  }
  const { data, error } = await ctx.supabase.from("lesson_qa").update(row).eq("id", id).eq("lesson_id", lessonId).select("id");
  if (error || !data?.length) {
    if (error) console.error("updateBankEntry failed", error);
    return { ok: false, error: "bank.error.notAllowed" };
  }
  return done(lessonId);
}

export async function deleteBankEntry(lessonId: string, id: string): Promise<BankResult> {
  const ctx = await staffClient();
  if (!ctx || !isUuid(lessonId) || !isUuid(id)) return { ok: false, error: "bank.error.notAllowed" };
  const { error } = await ctx.supabase.from("lesson_qa").delete().eq("id", id).eq("lesson_id", lessonId);
  if (error) return { ok: false, error: "bank.error.notAllowed" };
  return done(lessonId);
}

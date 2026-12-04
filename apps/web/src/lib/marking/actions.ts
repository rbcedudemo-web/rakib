"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiMarkAnswer, type AiMarkError } from "./ai";
import { MARKING_ERRORS, type MarkingError } from "./types";

export type MarkResult = { ok: true; marks: number } | { ok: false; error: MarkingError };

/** A teacher (or admin) gives marks to one written answer. The database checks who may mark what. */
export async function markAnswer(input: { answerId: string; marks: number; feedback: string; reason: string }): Promise<MarkResult> {
  const session = await getSession();
  if (!session || session.profile.role === "student") return { ok: false, error: "marking.error.notAllowed" };
  const marks = Number(input.marks);
  if (!Number.isFinite(marks) || marks < 0 || Math.round(marks * 2) !== marks * 2) return { ok: false, error: "marking.error.marks" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mark_answer", {
    p_answer_id: input.answerId,
    p_marks: marks,
    p_feedback: input.feedback.slice(0, 2000),
    p_reason: input.reason.slice(0, 500),
  });
  if (error) {
    const hint = (MARKING_ERRORS as readonly string[]).includes(error.hint ?? "") ? (error.hint as MarkingError) : "marking.error.failed";
    if (hint === "marking.error.failed") console.error("mark_answer failed", error);
    return { ok: false, error: hint };
  }
  revalidatePath("/admin/marking");
  revalidatePath("/teacher/review");
  revalidatePath("/teacher");
  return { ok: true, marks: Number((data as { marks: number }).marks) };
}

const AI_MARK_ERRORS: Record<AiMarkError, MessageKey> = {
  noKey: "aimark.error.noKey",
  aiBusy: "aimark.error.busy",
  aiFailed: "aimark.error.failed",
  refused: "aimark.error.failed",
  notFound: "aimark.error.failed",
  notWritten: "marking.error.notWritten",
  teacherMarked: "aimark.error.teacherMarked",
  noPhotos: "aimark.error.noPhotos",
  saveFailed: "aimark.error.failed",
};

export type AiMarkResult =
  | { ok: true; readable: true; marks: number; max: number }
  | { ok: true; readable: false }
  | { ok: false; error: MessageKey };

/** "AI দিয়ে দেখাও": a teacher asks AI to mark one waiting answer. The teacher can change the marks after. */
export async function aiMarkNow(answerId: string): Promise<AiMarkResult> {
  const session = await getSession();
  if (!session || session.profile.role === "student" || !isUuid(answerId)) return { ok: false, error: "marking.error.notAllowed" };
  const { data: row } = await createAdminClient()
    .from("attempt_answers")
    .select("id, attempt:exam_attempts(lesson_id)")
    .eq("id", answerId)
    .maybeSingle<{ id: string; attempt: { lesson_id: string } | null }>();
  if (!row?.attempt) return { ok: false, error: "aimark.error.failed" };
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc("teaches_lesson", { p_lesson_id: row.attempt.lesson_id });
  if (allowed !== true) return { ok: false, error: "marking.error.notAllowed" };

  const r = await aiMarkAnswer(answerId);
  if (!r.ok) return { ok: false, error: AI_MARK_ERRORS[r.error] };
  revalidatePath("/admin/marking");
  revalidatePath("/teacher/review");
  revalidatePath("/teacher");
  return r;
}

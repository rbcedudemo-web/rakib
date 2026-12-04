import "server-only";
import { effectiveMarkingParams, markingParamsFromDb } from "@rupshi/shared";
import { createAdminClient } from "@/lib/supabase/admin";
import { AiError, hasAiKey, logAiUsage, type AiErrorCode } from "@/lib/ai/common";
import { markWithClaude } from "@/lib/ai/marking";

export type AiMarkError = AiErrorCode | "notFound" | "notWritten" | "teacherMarked" | "noPhotos" | "saveFailed";
export type AiMarkOutcome =
  | { ok: true; marks: number; max: number; readable: true }
  | { ok: true; readable: false }
  | { ok: false; error: AiMarkError };

interface AnswerRow {
  id: string;
  image_paths: string[];
  marking_status: string;
  attempt: { id: string; lesson_id: string; student_id: string; status: string } | null;
  question: { type: string; prompt: string; model_answer: string | null; rubric: string | null; marking_params: unknown } | null;
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

/** Marks one written answer with AI and saves it (status "ai"; a teacher can still change it). */
export async function aiMarkAnswer(answerId: string): Promise<AiMarkOutcome> {
  if (!hasAiKey()) return { ok: false, error: "noKey" };
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("attempt_answers")
    .select(
      "id, image_paths, marking_status, attempt:exam_attempts(id, lesson_id, student_id, status), question:questions(type, prompt, model_answer, rubric, marking_params)",
    )
    .eq("id", answerId)
    .maybeSingle<AnswerRow>();
  if (!row?.attempt || !row.question) return { ok: false, error: "notFound" };
  if (row.question.type !== "written") return { ok: false, error: "notWritten" };
  if (row.marking_status === "teacher") return { ok: false, error: "teacherMarked" };
  if (row.image_paths.length === 0) return { ok: false, error: "noPhotos" };

  const { data: lesson } = await admin
    .from("lessons")
    .select("id, subject:subjects(class_id, name_bn, name_en), exam:exam_settings(written_marks)")
    .eq("id", row.attempt.lesson_id)
    .maybeSingle<{ id: string; subject: { class_id: number; name_bn: string; name_en: string } | null; exam: { written_marks: number } | null }>();
  const maxMarks = Number(lesson?.exam?.written_marks ?? 5);

  const images = (
    await Promise.all(
      row.image_paths.map(async (path) => {
        const { data } = await admin.storage.from("answer-sheets").download(path);
        if (!data) return null;
        const type = (IMAGE_TYPES as readonly string[]).includes(data.type) ? (data.type as ImageType) : "image/jpeg";
        return { data: Buffer.from(await data.arrayBuffer()), mediaType: type };
      }),
    )
  ).flatMap((x) => (x ? [x] : []));
  if (images.length === 0) return { ok: false, error: "noPhotos" };

  const params = effectiveMarkingParams(markingParamsFromDb(row.question.marking_params), maxMarks, row.question.rubric);
  try {
    const { mark, usage } = await markWithClaude({
      classLevel: lesson?.subject?.class_id ?? 9,
      subjectName: lesson?.subject?.name_en ?? "",
      prompt: row.question.prompt,
      modelAnswer: row.question.model_answer,
      rubric: row.question.rubric,
      params,
      maxMarks,
      images,
    });
    void logAiUsage("marking", usage, { userId: row.attempt.student_id, lessonId: row.attempt.lesson_id });
    const details = { ...mark, model: usage.model };
    const { error } = await admin.rpc("save_ai_mark", {
      p_answer_id: row.id,
      p_marks: mark.readable ? mark.total : null,
      p_feedback: mark.feedback,
      p_details: details,
    });
    if (error) {
      console.error("save_ai_mark failed", error);
      return { ok: false, error: "saveFailed" };
    }
    return mark.readable ? { ok: true, readable: true, marks: mark.total, max: maxMarks } : { ok: true, readable: false };
  } catch (err) {
    if (err instanceof AiError) {
      if (err.usage) void logAiUsage("marking", err.usage, { userId: row.attempt.student_id, lessonId: row.attempt.lesson_id });
      return { ok: false, error: err.code };
    }
    console.error("ai marking failed", err);
    return { ok: false, error: "aiFailed" };
  }
}

/** After a student submits: marks every written answer with photos that waits for a teacher. */
export async function aiMarkAttempt(attemptId: string): Promise<void> {
  if (!hasAiKey() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("attempt_answers")
      .select("id, image_paths")
      .eq("attempt_id", attemptId)
      .eq("marking_status", "pending_teacher");
    const ids = (data ?? []).filter((a) => (a.image_paths as string[]).length > 0).map((a) => a.id as string);
    await Promise.all(ids.map((id) => aiMarkAnswer(id)));
  } catch (err) {
    console.error("ai marking after submit failed", err);
  }
}

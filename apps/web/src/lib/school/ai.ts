import "server-only";
import { effectiveMarkingParams, markingParamsFromDb } from "@rupshi/shared";
import { createAdminClient } from "@/lib/supabase/admin";
import { AiError, hasAiKey, logAiUsage, type AiErrorCode } from "@/lib/ai/common";
import { markWithClaude } from "@/lib/ai/marking";

export type HomeworkAiError = AiErrorCode | "notFound" | "notWritten" | "teacherMarked" | "empty" | "saveFailed";
export type HomeworkAiOutcome = { ok: true; readable: boolean } | { ok: false; error: HomeworkAiError };

interface AnswerRow {
  id: string;
  answer_text: string | null;
  image_paths: string[];
  status: string;
  submission: { student_id: string; homework: { class_id: number; subject: string } | null } | null;
  item: { type: string; prompt: string; model_answer: string | null; rubric: string | null; marking_params: unknown; marks: number } | null;
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

/**
 * Marks one written homework answer (typed text and/or photos) with AI and saves marks,
 * advice for the student and part-by-part comments (status "ai"). A teacher's marks are
 * never overwritten; the teacher can change AI's marks any time.
 */
export async function aiMarkHomeworkAnswer(answerId: string): Promise<HomeworkAiOutcome> {
  if (!hasAiKey() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, error: "noKey" };
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("homework_answers")
    .select(
      "id, answer_text, image_paths, status, submission:homework_submissions(student_id, homework:homework(class_id, subject)), item:homework_items(type, prompt, model_answer, rubric, marking_params, marks)",
    )
    .eq("id", answerId)
    .maybeSingle<AnswerRow>();
  if (!row?.submission?.homework || !row.item) return { ok: false, error: "notFound" };
  if (row.item.type !== "written") return { ok: false, error: "notWritten" };
  if (row.status === "teacher") return { ok: false, error: "teacherMarked" };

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
  const text = row.answer_text?.trim() || null;
  if (!text && images.length === 0) return { ok: false, error: "empty" };

  const maxMarks = Number(row.item.marks);
  const params = effectiveMarkingParams(markingParamsFromDb(row.item.marking_params), maxMarks, row.item.rubric);
  const studentId = row.submission.student_id;
  try {
    const { mark, usage } = await markWithClaude({
      classLevel: row.submission.homework.class_id,
      subjectName: row.submission.homework.subject,
      prompt: row.item.prompt,
      modelAnswer: row.item.model_answer,
      rubric: row.item.rubric,
      params,
      maxMarks,
      answerText: text,
      images,
    });
    void logAiUsage("marking", usage, { userId: studentId });
    const { error } = await admin.rpc("save_homework_ai_mark", {
      p_answer_id: row.id,
      p_marks: mark.readable ? mark.total : null,
      p_feedback: mark.feedback,
      p_details: { ...mark, model: usage.model },
    });
    if (error) {
      console.error("save_homework_ai_mark failed", error);
      return { ok: false, error: "saveFailed" };
    }
    return { ok: true, readable: mark.readable };
  } catch (err) {
    if (err instanceof AiError) {
      if (err.usage) void logAiUsage("marking", err.usage, { userId: studentId });
      return { ok: false, error: err.code };
    }
    console.error("homework ai marking failed", err);
    return { ok: false, error: "aiFailed" };
  }
}

/** After a student sends answers: AI marks every written answer that waits. */
export async function aiMarkHomeworkSubmission(submissionId: string): Promise<void> {
  if (!hasAiKey() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { data } = await createAdminClient()
      .from("homework_answers")
      .select("id")
      .eq("submission_id", submissionId)
      .eq("status", "pending")
      .is("details", null);
    await Promise.all((data ?? []).map((a) => aiMarkHomeworkAnswer(a.id as string)));
  } catch (err) {
    console.error("homework ai marking after submit failed", err);
  }
}

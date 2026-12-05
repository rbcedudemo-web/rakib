"use server";

import {
  findBankAnswer, isUuid, LESSON_FILES, TUTOR_HISTORY_TURNS, TUTOR_MAX_QUESTION, type MessageKey,
} from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AiError, hasAiKey, logAiUsage } from "@/lib/ai/common";
import { askClaudeTutor, MAX_TUTOR_PDF_BYTES, type TutorTurn } from "@/lib/ai/tutor";

export type TutorSource = "bank" | "ai" | "offTopic";
export type TutorResult =
  | { ok: true; answer: string; source: TutorSource; used: number; limit: number | null }
  | { ok: false; error: MessageKey };

const DB_ERRORS = ["tutor.error.length", "tutor.error.locked", "tutor.error.limit", "tutor.error.noPackage"] as const;
const AI_ERRORS: Record<AiError["code"], MessageKey> = {
  noKey: "tutor.error.noKey",
  aiBusy: "tutor.error.busy",
  aiFailed: "tutor.error.failed",
  refused: "tutor.error.refused",
};

interface BankRow { id: string; question: string; answer: string; approved: boolean; hits: number }

/**
 * A student asks the lesson's AI Tutor a question.
 * 1. The database checks the lesson is open and the daily limit, and saves the question.
 * 2. The lesson's own question-answer bank is searched first: a match costs nothing.
 * 3. Only then Claude answers, from this lesson's transcript and note, and refuses other topics.
 */
export async function askTutor(lessonId: string, question: string): Promise<TutorResult> {
  const text = question.trim();
  if (!isUuid(lessonId)) return { ok: false, error: "tutor.error.failed" };
  if (text.length < 2 || text.length > TUTOR_MAX_QUESTION) return { ok: false, error: "tutor.error.length" };
  const session = await getSession();
  if (!session) return { ok: false, error: "tutor.error.locked" };

  const supabase = await createClient();
  const { data: started, error } = await supabase.rpc("tutor_start", { p_lesson_id: lessonId, p_question: text });
  if (error || !started) {
    const hint = (DB_ERRORS as readonly string[]).includes(error?.hint ?? "") ? (error!.hint as MessageKey) : "tutor.error.failed";
    if (hint === "tutor.error.failed") console.error("tutor_start failed", error);
    return { ok: false, error: hint };
  }
  const { conversation_id: conversationId, message_id: messageId, used, limit } =
    started as { conversation_id: string; message_id: string; used: number; limit: number | null };

  const admin = createAdminClient();
  const reply = async (answer: string, source: TutorSource): Promise<TutorResult> => {
    const { error: saveErr } = await admin
      .from("tutor_messages")
      .insert({ conversation_id: conversationId, role: "assistant", content: answer, attachments: { source } });
    if (saveErr) console.error("tutor answer not saved", saveErr);
    return { ok: true, answer, source, used, limit };
  };
  // When no answer can be given, take the question back so it does not count against the limit.
  const fail = async (key: MessageKey): Promise<TutorResult> => {
    await admin.from("tutor_messages").delete().eq("id", messageId);
    return { ok: false, error: key };
  };

  // ---- 1. the lesson's own bank
  const { data: bankData } = await admin
    .from("lesson_qa")
    .select("id, question, answer, approved, hits")
    .eq("lesson_id", lessonId)
    .order("approved", { ascending: false })
    .order("hits", { ascending: false })
    .limit(500);
  const bank = (bankData ?? []) as BankRow[];
  const match = findBankAnswer(text, bank);
  if (match) {
    await admin.from("lesson_qa").update({ hits: match.entry.hits + 1 }).eq("id", match.entry.id);
    return reply(match.entry.answer, "bank");
  }

  // ---- 2. Claude
  if (!hasAiKey()) return fail("tutor.error.noKey");
  const { data: lesson } = await admin
    .from("lessons")
    .select("id, title, description, transcript_path, note_pdf_path, subject:subjects(class_id, version, name_bn, name_en)")
    .eq("id", lessonId)
    .maybeSingle<{
      id: string; title: string; description: string | null; transcript_path: string | null; note_pdf_path: string | null;
      subject: { class_id: number; version: string; name_bn: string; name_en: string } | null;
    }>();
  if (!lesson) return fail("tutor.error.failed");

  const [transcript, notePdf, historyData] = await Promise.all([
    lesson.transcript_path
      ? admin.storage.from(LESSON_FILES.transcript.bucket).download(lesson.transcript_path).then(({ data }) => data?.text() ?? null)
      : null,
    lesson.note_pdf_path
      ? admin.storage.from(LESSON_FILES.note.bucket).download(lesson.note_pdf_path)
          .then(async ({ data }) => (data && data.size <= MAX_TUTOR_PDF_BYTES ? Buffer.from(await data.arrayBuffer()) : null))
      : null,
    admin
      .from("tutor_messages")
      .select("role, content, created_at")
      .eq("conversation_id", conversationId)
      .neq("id", messageId)
      .order("created_at", { ascending: false })
      .limit(TUTOR_HISTORY_TURNS),
  ]);
  const history = ((historyData.data ?? []) as TutorTurn[]).reverse().map((m) => ({ role: m.role, content: m.content }));
  const subject = lesson.subject;

  try {
    const r = await askClaudeTutor(
      {
        classLevel: subject?.class_id ?? 9,
        subjectName: subject ? `${subject.name_en} (${subject.name_bn})` : "",
        lessonTitle: lesson.title,
        description: lesson.description,
        transcript: transcript?.trim() || null,
        notePdf,
        bank: bank.filter((b) => b.approved).slice(0, 40).map((b) => ({ question: b.question, answer: b.answer })),
      },
      history,
      text,
    );
    void logAiUsage("tutor", r.usage, { userId: session.user.id, lessonId });
    if (r.onTopic && r.standalone) {
      // Kept for the teachers to check; an exact repeat of this question is then answered for free.
      const { error: qaErr } = await admin
        .from("lesson_qa")
        .insert({ lesson_id: lessonId, question: text, answer: r.answer, source: "ai", approved: false });
      if (qaErr) console.error("tutor answer not added to the bank", qaErr);
    }
    return reply(r.answer, r.onTopic ? "ai" : "offTopic");
  } catch (err) {
    if (err instanceof AiError) {
      if (err.usage) void logAiUsage("tutor", err.usage, { userId: session.user.id, lessonId });
      return fail(AI_ERRORS[err.code]);
    }
    console.error("tutor failed", err);
    return fail("tutor.error.failed");
  }
}

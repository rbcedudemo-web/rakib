"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiMarkHomeworkAnswer, type HomeworkAiError } from "./ai";
import type { BankQuestion } from "./types";

export type BankResult = { ok: true; id?: string; count?: number } | { ok: false; error: MessageKey };

const KNOWN = new Set<string>([
  "school.error.notYours", "school.error.closed", "school.error.empty", "school.error.class", "school.error.subject",
  "school.error.title", "school.error.total", "school.error.due", "school.error.marks", "school.error.sentOnce",
  "school.bank.error.bad", "school.bank.error.mcq", "school.bank.error.modelAnswer", "school.bank.error.chapter",
  "school.bank.error.missing", "school.bank.error.tooMany", "exam.error.tooManyPhotos",
  "school.ai.error.noCredits", "school.ai.error.package",
]);
function fail(error: { hint?: string | null; message?: string } | null): { ok: false; error: MessageKey } {
  const hint = error?.hint ?? "";
  if (!KNOWN.has(hint)) console.error("school bank rpc failed", error);
  return { ok: false, error: (KNOWN.has(hint) ? hint : "school.error.server") as MessageKey };
}
const id = (v: string | null | undefined) => (v && isUuid(v) ? v : null);

// ------------------------------------------------------- own question bank ----
export interface QuestionInput {
  classId: number;
  subjectId: string;
  chapterId?: string | null;
  chapter?: string;
  type: "mcq" | "written";
  prompt: string;
  options?: string[];
  correctIndex?: number;
  explanation?: string;
  modelAnswer?: string;
  rubric?: string;
  marks?: number;
  language?: "bn" | "en";
}

function toDb(q: Partial<QuestionInput>) {
  return {
    class_id: q.classId,
    subject_id: id(q.subjectId),
    chapter_id: id(q.chapterId),
    chapter: q.chapter ?? null,
    type: q.type,
    prompt: q.prompt,
    options: q.options,
    correct_index: q.correctIndex,
    explanation: q.explanation ?? null,
    model_answer: q.modelAnswer ?? null,
    rubric: q.rubric ?? null,
    marks: q.marks ?? null,
    language: q.language ?? "bn",
  };
}

export async function saveSchoolQuestion(questionId: string | null, q: QuestionInput): Promise<BankResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_school_question", { p_id: id(questionId), p: toDb(q) });
  if (error) return fail(error);
  revalidatePath("/school/questions");
  return { ok: true, id: data as string };
}

/** Many questions at once (Word / pasted text, read in the browser with the RBC admin's reader). */
export async function importSchoolQuestions(
  common: { classId: number; subjectId: string; chapterId?: string | null; chapter?: string; language: "bn" | "en" },
  items: { type: "mcq" | "written"; prompt: string; options: string[]; correctIndex: number; explanation: string; modelAnswer: string; rubric: string }[],
): Promise<BankResult> {
  if (items.length === 0 || items.length > 200) return { ok: false, error: "school.bank.error.bad" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_school_questions", {
    p_common: { class_id: common.classId, subject_id: id(common.subjectId), chapter_id: id(common.chapterId), chapter: common.chapter ?? null, language: common.language },
    p_items: items.map((q) => ({
      type: q.type, prompt: q.prompt, explanation: q.explanation || null,
      ...(q.type === "mcq" ? { options: q.options, correct_index: q.correctIndex } : { model_answer: q.modelAnswer, rubric: q.rubric || null }),
    })),
  });
  if (error) return fail(error);
  revalidatePath("/school/questions");
  return { ok: true, count: data as number };
}

export async function deleteSchoolQuestion(questionId: string): Promise<BankResult> {
  if (!isUuid(questionId)) return { ok: false, error: "school.error.notYours" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_school_question", { p_id: questionId });
  if (error) return fail(error);
  revalidatePath("/school/questions");
  return { ok: true };
}

export interface BankFilter { classId: number; subjectId?: string | null; chapter?: string; q?: string }

export interface ChapterInfo { name: string; own: number; rbc: number }

/** Every chapter name of a class + subject in both banks, with question counts (school staff). */
export async function loadChapters(classId: number, subjectId: string | null): Promise<ChapterInfo[]> {
  if (!Number.isInteger(classId) || classId < 6 || classId > 12) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("school_chapters", { p_class: classId, p_subject_id: id(subjectId) });
  if (error) {
    console.error("school_chapters failed", error);
    return [];
  }
  return (data ?? []) as ChapterInfo[];
}

/** The homework form's two panels: the school's own bank and the RBC bank. */
export async function searchBanks(f: BankFilter): Promise<{ own: BankQuestion[]; rbc: BankQuestion[] } | null> {
  const session = await getSession();
  if (!session || !["school_admin", "school_teacher"].includes(session.profile.role)) return null;
  const supabase = await createClient();
  const args = { p_class: f.classId, p_subject_id: id(f.subjectId), p_chapter: f.chapter?.trim().slice(0, 150) || null, p_q: f.q?.slice(0, 80) || null };
  const [own, rbc] = await Promise.all([supabase.rpc("school_bank", args), supabase.rpc("school_rbc_bank", args)]);
  if (own.error || rbc.error) {
    console.error("bank search failed", own.error ?? rbc.error);
    return null;
  }
  return { own: (own.data ?? []) as BankQuestion[], rbc: (rbc.data ?? []) as BankQuestion[] };
}

// ------------------------------------------------------------- homework ----
export interface HomeworkItemInput { source: "own" | "rbc" | "new"; id?: string; prompt?: string; modelAnswer?: string; marks?: number }

export async function giveHomework(input: {
  classId: number; subjectId: string | null; subject: string; chapter: string; title: string;
  instructions: string; total: number | null; due: string; items: HomeworkItemInput[];
}): Promise<BankResult> {
  const due = new Date(input.due);
  if (Number.isNaN(due.getTime())) return { ok: false, error: "school.error.due" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("give_homework", {
    p: {
      class_id: input.classId,
      subject_id: id(input.subjectId),
      subject: input.subject,
      chapter: input.chapter.trim().slice(0, 150) || null,
      title: input.title,
      instructions: input.instructions,
      total: input.total,
      due_at: due.toISOString(),
      items: input.items.slice(0, 50).map((it) =>
        it.source === "new"
          ? { source: "new", prompt: it.prompt ?? "", model_answer: it.modelAnswer ?? null, marks: it.marks ?? null }
          : { source: it.source, id: id(it.id), marks: it.marks ?? null }),
    },
  });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true, id: data as string };
}

/** A teacher's marks and advice for one answer (always wins over AI). */
export async function markHomeworkAnswer(answerId: string, marks: number, feedback: string): Promise<BankResult> {
  if (!isUuid(answerId) || !Number.isFinite(marks) || Math.round(marks * 2) !== marks * 2) return { ok: false, error: "school.error.marks" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_homework_answer", { p_answer_id: answerId, p_marks: marks, p_feedback: feedback.slice(0, 2000) });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true };
}

const AI_ERRORS: Record<HomeworkAiError, MessageKey> = {
  noKey: "aimark.error.noKey",
  aiBusy: "aimark.error.busy",
  aiFailed: "aimark.error.failed",
  refused: "aimark.error.failed",
  notFound: "aimark.error.failed",
  notWritten: "marking.error.notWritten",
  teacherMarked: "aimark.error.teacherMarked",
  empty: "school.error.empty",
  saveFailed: "aimark.error.failed",
};

/** "AI দিয়ে দেখাও" on one waiting written answer (school staff of that homework). */
export interface SchoolAiStatus {
  credits: number;
  used: number;
  packages: { code: string; credits: number; price: number }[];
  purchases: { credits: number; price: number; status: string; at: string; by: string | null }[];
}

/** The school's AI marking credits and packages (school staff). */
export async function loadSchoolAi(): Promise<SchoolAiStatus | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("school_ai_status");
  if (error) {
    console.error("school_ai_status failed", error);
    return null;
  }
  return data as SchoolAiStatus;
}

/** Demo payment: adds the package's credits at once (no money moves in the demo). */
export async function buySchoolAiPackage(code: string): Promise<BankResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("buy_school_ai_package", { p_code: code.slice(0, 30) });
  if (error) return fail(error);
  revalidatePath("/school", "layout");
  return { ok: true, count: data as number };
}

export async function aiMarkHomeworkNow(answerId: string): Promise<BankResult> {
  if (!isUuid(answerId)) return { ok: false, error: "school.error.notYours" };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, error: "aimark.error.noKey" };
  const { data: row } = await createAdminClient()
    .from("homework_answers")
    .select("id, submission:homework_submissions(homework_id)")
    .eq("id", answerId)
    .maybeSingle<{ id: string; submission: { homework_id: string } | null }>();
  if (!row?.submission) return { ok: false, error: "school.error.notYours" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("homework_view", { p_id: row.submission.homework_id }); // checks who may
  if (error) return fail(error);
  // One credit of the school's AI package per answer; given back when AI could not mark it.
  const admin = createAdminClient();
  const take = await admin.rpc("school_ai_take_credit", { p_answer_id: answerId });
  if (take.error) return fail(take.error);
  const school = take.data as string;
  const r = await aiMarkHomeworkAnswer(answerId);
  if (!r.ok || !r.readable) await admin.rpc("school_ai_refund", { p_school: school });
  if (!r.ok) return { ok: false, error: AI_ERRORS[r.error] };
  revalidatePath("/school", "layout");
  return r.readable ? { ok: true } : { ok: false, error: "school.ai.unreadable" };
}

// -------------------------------------------------------------- student ----
export interface AnswerInput { itemId: string; choice?: number | null; text?: string; paths?: string[] }

export async function submitHomeworkAnswers(homeworkId: string, answers: AnswerInput[]): Promise<BankResult> {
  if (!isUuid(homeworkId)) return { ok: false, error: "school.error.notYours" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_homework_answers", {
    p_homework_id: homeworkId,
    p_answers: answers.filter((a) => isUuid(a.itemId)).slice(0, 50).map((a) => ({
      item_id: a.itemId,
      choice: typeof a.choice === "number" ? a.choice : null,
      text: a.text?.slice(0, 5000) ?? null,
      paths: (a.paths ?? []).slice(0, 4),
    })),
  });
  if (error) return fail(error);
  // Written answers wait for the teacher (AI marking only when a teacher asks, from a paid package).
  const r = data as { id: string; waiting: number };
  revalidatePath("/me/school");
  return { ok: true, id: r.id };
}

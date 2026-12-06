export interface HomeworkRow {
  id: string; class_id: number; subject: string; title: string; instructions: string | null;
  total_marks: number; due_at: string; created_at: string;
  teacher_id: string | null; teacher_name: string | null; mine: boolean;
  students: number; submitted: number; marked: number;
}

export interface SchoolStudentRow {
  id: string; name: string | null; code: string | null; phone: string | null; class_id: number; version: string | null;
  given: number; given_week: number; submitted: number; submitted_week: number;
  avg_percent: number | null; avg_week: number | null;
}

export interface MyHomework {
  id: string; subject: string; title: string; instructions: string | null; total_marks: number;
  due_at: string; created_at: string; teacher_name: string | null; open: boolean;
  submitted_at: string | null; answer_text: string | null; image_paths: string[];
  marks: number | null; feedback: string | null; marked_at: string | null;
  chapter: string | null; items: MyHomeworkItem[];
}

/** A question in the school's own bank or the RBC bank, as teachers see it (answers included). */
export interface BankQuestion {
  id: string;
  type: "mcq" | "written";
  prompt: string;
  options: string[] | null;
  correct_index: number | null;
  explanation: string | null;
  model_answer: string | null;
  rubric: string | null;
  marks: number;
  language: "bn" | "en";
  subject_id: string;
  subject: string | null;
  chapter_id: string | null;
  chapter: string | null;
  // own bank only
  class_id?: number;
  writer?: string | null;
  can_edit?: boolean;
  // RBC bank only
  lesson?: string;
}

/** One question of a homework as the student sees it, with their answer and marks. */
export interface MyHomeworkItem {
  id: string;
  type: "mcq" | "written";
  prompt: string;
  options: string[] | null;
  marks: number;
  language: "bn" | "en";
  correct_index: number | null; // after the due time only
  explanation: string | null;
  choice: number | null;
  answer_text: string | null;
  image_paths: string[];
  got: number | null;
  feedback: string | null;
  status: "auto" | "pending" | "ai" | "teacher" | null;
  points: { text: string; max: number; awarded: number; comment: string }[] | null;
}

/** A homework question as the teacher sees it (answers included). */
export interface HomeworkItemView {
  id: string; sort: number; source: "own" | "rbc" | "new"; type: "mcq" | "written"; prompt: string;
  options: string[] | null; correct_index: number | null; model_answer: string | null; rubric: string | null;
  marks: number; language: "bn" | "en";
}

export interface HomeworkAnswerView {
  id: string; item_id: string; choice: number | null; answer_text: string | null; image_paths: string[];
  marks: number | null; feedback: string | null; status: "auto" | "pending" | "ai" | "teacher";
  details: { points?: { text: string; max: number; awarded: number; comment: string }[]; teacherNote?: string; readable?: boolean } | null;
}

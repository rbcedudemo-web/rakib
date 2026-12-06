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
}

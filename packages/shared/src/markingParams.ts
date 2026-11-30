/**
 * "নম্বর দেওয়ার নিয়ম" for one written question: the form an admin fills in so
 * that AI marks a photo of a student's answer the way a teacher would.
 *
 *   points          the parts or key points the answer must have, each with marks
 *                   (for a creative question: ক 1, খ 2, গ 3, ঘ 4)
 *   partial         may a part get some of its marks (half marks allowed)?
 *   languageMarks   marks for language, spelling and neat writing (part of the total)
 *   strictness      lenient / normal / strict
 *   notes           anything else the marker must know
 *
 * The marks of the points plus languageMarks must add up to the question's full marks.
 */

export const MARKING_STRICTNESS = ["lenient", "normal", "strict"] as const;
export type MarkingStrictness = (typeof MARKING_STRICTNESS)[number];

export interface MarkingPoint {
  text: string;
  marks: number;
}

export interface MarkingParams {
  points: MarkingPoint[];
  partial: boolean;
  languageMarks: number;
  strictness: MarkingStrictness;
  notes: string;
}

export const MARKING_LIMITS = { points: 10, pointText: 500, notes: 1000 } as const;
export const MARKING_MODEL = "claude-sonnet-5-5";

export type MarkingParamsError = "noPoints" | "tooMany" | "pointText" | "pointMarks" | "languageMarks" | "total";

export const roundHalf = (n: number) => Math.round(n * 2) / 2;
const isHalfStep = (n: number) => Number.isFinite(n) && Math.abs(n * 2 - Math.round(n * 2)) < 1e-9;

/** Checks the form. maxMarks is the full marks of a written question in this lesson's exam. */
export function cleanMarkingParams(
  input: { points?: unknown; partial?: unknown; languageMarks?: unknown; strictness?: unknown; notes?: unknown },
  maxMarks: number,
): { ok: true; params: MarkingParams } | { ok: false; error: MarkingParamsError } {
  const raw = Array.isArray(input.points) ? input.points : [];
  const points: MarkingPoint[] = [];
  for (const p of raw) {
    const text = typeof p?.text === "string" ? p.text.trim() : "";
    const marks = Number(p?.marks);
    if (!text && !(marks > 0)) continue; // an empty row in the form
    if (!text || text.length > MARKING_LIMITS.pointText) return { ok: false, error: "pointText" };
    if (!(marks > 0) || !isHalfStep(marks)) return { ok: false, error: "pointMarks" };
    points.push({ text, marks });
  }
  if (points.length === 0) return { ok: false, error: "noPoints" };
  if (points.length > MARKING_LIMITS.points) return { ok: false, error: "tooMany" };
  const languageMarks = input.languageMarks === undefined || input.languageMarks === "" ? 0 : Number(input.languageMarks);
  if (!(languageMarks >= 0) || !isHalfStep(languageMarks)) return { ok: false, error: "languageMarks" };
  const total = points.reduce((s, p) => s + p.marks, 0) + languageMarks;
  if (Math.abs(total - maxMarks) > 1e-9) return { ok: false, error: "total" };
  const strictness = (MARKING_STRICTNESS as readonly unknown[]).includes(input.strictness)
    ? (input.strictness as MarkingStrictness)
    : "normal";
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, MARKING_LIMITS.notes) : "";
  return { ok: true, params: { points, partial: input.partial !== false, languageMarks, strictness, notes } };
}

/** Database shape (snake_case jsonb) to the form shape; null when not set or broken. */
export function markingParamsFromDb(raw: unknown): MarkingParams | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const points = Array.isArray(r.points)
    ? r.points
        .map((p) => ({ text: String((p as MarkingPoint)?.text ?? ""), marks: Number((p as MarkingPoint)?.marks) }))
        .filter((p) => p.text && p.marks > 0)
    : [];
  if (points.length === 0) return null;
  return {
    points,
    partial: r.partial !== false,
    languageMarks: Number(r.language_marks) > 0 ? Number(r.language_marks) : 0,
    strictness: (MARKING_STRICTNESS as readonly unknown[]).includes(r.strictness) ? (r.strictness as MarkingStrictness) : "normal",
    notes: typeof r.notes === "string" ? r.notes : "",
  };
}

export function markingParamsToDb(p: MarkingParams) {
  return { points: p.points, partial: p.partial, language_marks: p.languageMarks, strictness: p.strictness, notes: p.notes };
}

/** Total of a saved form (0 when not set), to warn when the exam's full marks changed later. */
export function markingParamsTotal(p: MarkingParams | null): number {
  return p ? p.points.reduce((s, x) => s + x.marks, 0) + p.languageMarks : 0;
}

/**
 * When no form was filled in, AI still marks: the whole answer is one point worth
 * the full marks, judged against the model answer and the written rubric.
 */
export function effectiveMarkingParams(p: MarkingParams | null, maxMarks: number, rubric: string | null): MarkingParams {
  if (p && Math.abs(markingParamsTotal(p) - maxMarks) < 1e-9) return p;
  if (p) {
    // Full marks changed after the form was saved: scale every part to the new total.
    const f = maxMarks / markingParamsTotal(p);
    return { ...p, points: p.points.map((x) => ({ ...x, marks: x.marks * f })), languageMarks: p.languageMarks * f };
  }
  return {
    points: [{ text: rubric?.trim() || "The whole answer, compared with the model answer", marks: maxMarks }],
    partial: true,
    languageMarks: 0,
    strictness: "normal",
    notes: "",
  };
}

// ------------------------------------------------------------ AI result ----

export const AI_MARK_JSON_SCHEMA = {
  type: "object",
  properties: {
    readable: { type: "boolean" },
    points: {
      type: "array",
      items: {
        type: "object",
        properties: { awarded: { type: "number" }, comment: { type: "string" } },
        required: ["awarded", "comment"],
        additionalProperties: false,
      },
    },
    language_awarded: { type: "number" },
    feedback: { type: "string" },
    teacher_note: { type: "string" },
  },
  required: ["readable", "points", "language_awarded", "feedback", "teacher_note"],
  additionalProperties: false,
} as const;

export interface AiMarkPoint {
  text: string;
  max: number;
  awarded: number;
  comment: string;
}

export interface AiMark {
  readable: boolean;
  total: number;
  max: number;
  points: AiMarkPoint[];
  languageAwarded: number;
  languageMax: number;
  feedback: string;
  teacherNote: string;
}

const clampTo = (n: unknown, max: number, partial: boolean) => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v >= max) return max;
  return partial ? Math.min(max, roundHalf(v)) : v >= max / 2 ? max : 0;
};

/**
 * Turns the model's JSON into marks we can trust: every part is kept within its
 * own marks, half steps only, and the total is added up here, not by the model.
 */
export function cleanAiMark(raw: unknown, params: MarkingParams, maxMarks: number): AiMark | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { readable?: unknown; points?: unknown; language_awarded?: unknown; feedback?: unknown; teacher_note?: unknown };
  if (typeof r.readable !== "boolean" || !Array.isArray(r.points)) return null;
  const given = r.points as { awarded?: unknown; comment?: unknown }[];
  const points: AiMarkPoint[] = params.points.map((p, i) => ({
    text: p.text,
    max: p.marks,
    awarded: r.readable ? clampTo(given[i]?.awarded, p.marks, params.partial) : 0,
    comment: typeof given[i]?.comment === "string" ? String(given[i]!.comment).trim().slice(0, 600) : "",
  }));
  const languageAwarded = r.readable && params.languageMarks > 0 ? clampTo(r.language_awarded, params.languageMarks, true) : 0;
  const sum = points.reduce((s, p) => s + p.awarded, 0) + languageAwarded;
  const total = Math.max(0, Math.min(maxMarks, roundHalf(sum)));
  return {
    readable: r.readable,
    total,
    max: maxMarks,
    points,
    languageAwarded,
    languageMax: params.languageMarks,
    feedback: typeof r.feedback === "string" ? r.feedback.trim().slice(0, 1500) : "",
    teacherNote: typeof r.teacher_note === "string" ? r.teacher_note.trim().slice(0, 1000) : "",
  };
}

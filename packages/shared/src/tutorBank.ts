/**
 * AI Tutor helpers that run without AI: the lesson's own question-answer bank.
 *
 * Before the tutor calls Claude it looks for the same question in the lesson's
 * bank (answers a teacher wrote or approved, and earlier AI answers). A match
 * is answered for free. Matching is strict on purpose: a missed match only
 * costs one cheap AI call, but a wrong match gives a student the wrong answer.
 */

export const TUTOR_MAX_QUESTION = 500;
export const TUTOR_DAILY_LIMIT = 30;
export const TUTOR_HISTORY_TURNS = 6;
export const TUTOR_MODEL = "claude-haiku-5-5";

/** Lowercase, no punctuation (Bangla danda too), Bangla digits as ASCII, single spaces. */
export function normalizeQuestion(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‌‍]/g, "")
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function trigrams(s: string): Map<string, number> {
  const padded = ` ${s} `;
  const out = new Map<string, number>();
  const chars = Array.from(padded);
  for (let i = 0; i + 3 <= chars.length; i++) {
    const g = chars.slice(i, i + 3).join("");
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

function dice<T>(a: Map<T, number>, b: Map<T, number>): number {
  let total = 0;
  let common = 0;
  for (const n of a.values()) total += n;
  for (const n of b.values()) total += n;
  for (const [k, n] of a) common += Math.min(n, b.get(k) ?? 0);
  return total === 0 ? 0 : (2 * common) / total;
}

function words(s: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const w of s.split(" ")) if (w) out.set(w, (out.get(w) ?? 0) + 1);
  return out;
}

/**
 * How alike two questions are, 0 to 1. Both the letters and the whole words
 * must agree, so "বিশেষ্য কী" and "বিশেষণ কী" (one letter apart) do not match.
 */
export function questionSimilarity(a: string, b: string): number {
  const na = normalizeQuestion(a);
  const nb = normalizeQuestion(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  return Math.min(dice(trigrams(na), trigrams(nb)), dice(words(na), words(nb)));
}

export interface BankEntry {
  id: string;
  question: string;
  answer: string;
  approved: boolean;
}

/** An approved answer needs a close match; an unchecked AI answer only an exact one. */
export const BANK_MATCH = { approved: 0.8, unchecked: 1 } as const;

export function findBankAnswer<T extends BankEntry>(question: string, bank: readonly T[]): { entry: T; score: number } | null {
  let best: { entry: T; score: number } | null = null;
  for (const entry of bank) {
    const score = questionSimilarity(question, entry.question);
    const need = entry.approved ? BANK_MATCH.approved : BANK_MATCH.unchecked;
    if (score < need) continue;
    // Prefer a teacher-approved answer when two are equally close.
    if (!best || score > best.score || (score === best.score && entry.approved && !best.entry.approved)) best = { entry, score };
  }
  return best;
}

/** Structured answer the tutor model must return. */
export const TUTOR_JSON_SCHEMA = {
  type: "object",
  properties: {
    on_topic: { type: "boolean" },
    standalone: { type: "boolean" },
    answer: { type: "string" },
  },
  required: ["on_topic", "standalone", "answer"],
  additionalProperties: false,
} as const;

/**
 * standalone: the question makes sense without the earlier chat ("বিশেষ্য কী?"),
 * unlike "আরেকটু বুঝিয়ে বলো". Only standalone answers are kept in the bank.
 */
export function cleanTutorReply(raw: unknown): { onTopic: boolean; standalone: boolean; answer: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { on_topic?: unknown; standalone?: unknown; answer?: unknown };
  if (typeof r.on_topic !== "boolean" || typeof r.answer !== "string") return null;
  const answer = r.answer.trim().slice(0, 6000);
  return answer ? { onTopic: r.on_topic, standalone: r.standalone === true, answer } : null;
}

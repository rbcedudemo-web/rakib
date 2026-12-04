import { describe, expect, it } from "vitest";
import {
  aiCostUsd, cleanAiMark, cleanMarkingParams, cleanTutorReply, effectiveMarkingParams, findBankAnswer,
  markingParamsFromDb, markingParamsToDb, normalizeQuestion, questionSimilarity,
} from "./index";

describe("tutor bank matching", () => {
  it("normalizes punctuation, danda and Bangla digits", () => {
    expect(normalizeQuestion("  বিশেষ্য কাকে বলে?। ")).toBe("বিশেষ্য কাকে বলে");
    expect(normalizeQuestion("৩ + ৫ কত?")).toBe("3 5 কত");
    expect(normalizeQuestion("What IS a Noun?")).toBe("what is a noun");
  });

  it("does not mix up questions one letter apart", () => {
    expect(questionSimilarity("বিশেষ্য কী?", "বিশেষণ কী?")).toBeLessThan(0.8);
    expect(questionSimilarity("বিশেষ্য কী?", "বিশেষ্য কী")).toBe(1);
  });

  it("uses approved answers for close questions and unchecked ones only for exact", () => {
    const bank = [
      { id: "a", question: "সর্বনাম পদ কাকে বলে উদাহরণসহ লেখ", answer: "A", approved: true },
      { id: "b", question: "ক্রিয়া পদ কী", answer: "B", approved: false },
    ];
    expect(findBankAnswer("সর্বনাম পদ কাকে বলে? উদাহরণসহ লেখো", bank)?.entry.id).toBe("a");
    expect(findBankAnswer("ক্রিয়া পদ কী?", bank)?.entry.id).toBe("b");
    expect(findBankAnswer("ক্রিয়া পদ কত প্রকার?", bank)).toBeNull();
    expect(findBankAnswer("ভাব কী", bank)).toBeNull();
  });

  it("prefers the approved answer on a tie", () => {
    const bank = [
      { id: "ai", question: "noun ki", answer: "x", approved: false },
      { id: "t", question: "noun ki", answer: "y", approved: true },
    ];
    expect(findBankAnswer("Noun ki?", bank)?.entry.id).toBe("t");
  });

  it("reads the tutor JSON", () => {
    expect(cleanTutorReply({ on_topic: false, standalone: true, answer: " দুঃখিত " })).toEqual({ onTopic: false, standalone: true, answer: "দুঃখিত" });
    expect(cleanTutorReply({ on_topic: true, answer: "ok" })?.standalone).toBe(false);
    expect(cleanTutorReply({ on_topic: true, answer: "" })).toBeNull();
    expect(cleanTutorReply("x")).toBeNull();
  });

  it("prices Haiku", () => {
    expect(aiCostUsd("claude-haiku-5-5", 1_000_000, 1_000_000)).toBe(0.6);
  });
});

describe("marking parameters", () => {
  const form = {
    points: [{ text: "ক) জ্ঞান", marks: 1 }, { text: "খ) অনুধাবন", marks: 2 }, { text: "", marks: "" }, { text: "গ) প্রয়োগ", marks: 1.5 }],
    partial: true,
    languageMarks: 0.5,
    strictness: "strict",
    notes: "বানান ভুলে নম্বর কাটবে না",
  };

  it("accepts a form that adds up to full marks, skipping empty rows", () => {
    const r = cleanMarkingParams(form, 5);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.params.points).toHaveLength(3);
      expect(r.params.strictness).toBe("strict");
      expect(markingParamsFromDb(markingParamsToDb(r.params))).toEqual(r.params);
    }
  });

  it("explains what is wrong", () => {
    expect(cleanMarkingParams(form, 10)).toEqual({ ok: false, error: "total" });
    expect(cleanMarkingParams({ ...form, points: [] }, 5)).toEqual({ ok: false, error: "noPoints" });
    expect(cleanMarkingParams({ ...form, points: [{ text: "x", marks: 0.3 }] }, 0.3)).toEqual({ ok: false, error: "pointMarks" });
    expect(cleanMarkingParams({ ...form, points: [{ text: "", marks: 2 }] }, 2)).toEqual({ ok: false, error: "pointText" });
    expect(cleanMarkingParams({ ...form, languageMarks: -1 }, 5)).toEqual({ ok: false, error: "languageMarks" });
  });

  it("falls back to one point when no form is set, and scales when full marks changed", () => {
    expect(effectiveMarkingParams(null, 5, "সংজ্ঞা ২, উদাহরণ ৩").points).toEqual([{ text: "সংজ্ঞা ২, উদাহরণ ৩", marks: 5 }]);
    const r = cleanMarkingParams(form, 5);
    if (!r.ok) throw new Error("form");
    const scaled = effectiveMarkingParams(r.params, 10, null);
    expect(scaled.points.map((p) => p.marks)).toEqual([2, 4, 3]);
    expect(scaled.languageMarks).toBe(1);
  });

  it("keeps AI marks inside each part and adds them up itself", () => {
    const r = cleanMarkingParams(form, 5);
    if (!r.ok) throw new Error("form");
    const mark = cleanAiMark({
      readable: true,
      points: [{ awarded: 3, comment: "ভালো" }, { awarded: 1.26, comment: "" }, { awarded: -2, comment: "" }],
      language_awarded: 0.5, feedback: "চমৎকার", teacher_note: "", total: 99,
    }, r.params, 5);
    expect(mark?.points.map((p) => p.awarded)).toEqual([1, 1.5, 0]);
    expect(mark?.total).toBe(3);
  });

  it("gives all or nothing per part when part marks are off, and zero when unreadable", () => {
    const params = { points: [{ text: "a", marks: 2 }, { text: "b", marks: 2 }], partial: false, languageMarks: 0, strictness: "normal" as const, notes: "" };
    expect(cleanAiMark({ readable: true, points: [{ awarded: 1.5, comment: "" }, { awarded: 0.5, comment: "" }], language_awarded: 0, feedback: "", teacher_note: "" }, params, 4)?.total).toBe(2);
    const unreadable = cleanAiMark({ readable: false, points: [{ awarded: 2, comment: "" }], language_awarded: 0, feedback: "", teacher_note: "ঝাপসা" }, params, 4);
    expect(unreadable?.readable).toBe(false);
    expect(unreadable?.total).toBe(0);
    expect(cleanAiMark({ points: [] }, params, 4)).toBeNull();
  });
});

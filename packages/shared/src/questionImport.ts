/**
 * Reads many MCQs at once from text written in a fixed, teacher-friendly format
 * (typed, pasted from Word, or taken from a .docx file):
 *
 *   ১. 'পদ্ম' শব্দের উচ্চারণ কোনটি?
 *   ক) পদ্‌মো
 *   খ) পদ্দোঁ
 *   গ) পোদ্‌মো
 *   ঘ) পদমো
 *   উত্তর: খ
 *   ব্যাখ্যা: শব্দের মাঝে ম-ফলা আগের বর্ণকে দ্বিত্ব করে।
 *
 * Numbers, option letters (ক-ঘ or A-D) and the explanation are flexible; Word's
 * automatic numbering (lost when copied) is handled too. Free: no AI involved.
 *
 * The same file can also hold written / creative (সৃজনশীল) questions after a
 * heading line such as "সৃজনশীল প্রশ্ন" or "লিখিত প্রশ্ন" ("বহুনির্বাচনি প্রশ্ন"
 * switches back to MCQs). There everything up to "উত্তর:" is the question
 * (stimulus and ক খ গ ঘ parts included), then the model answer, then an optional
 * "নম্বর দেওয়ার নিয়ম:" (marking guide):
 *
 *   সৃজনশীল প্রশ্ন
 *   ১. উদ্দীপক: …
 *   ক. … খ. … গ. … ঘ. …
 *   উত্তর:
 *   ক. … খ. …
 *   নম্বর দেওয়ার নিয়ম: …
 */
import { cleanQuestion, MCQ_OPTION_COUNT, type CleanQuestion } from "./questions";

export type ImportError = "noPrompt" | "optionCount" | "noAnswer" | "badAnswer" | "sameOptions" | "noModelAnswer";

export interface ImportBlock {
  index: number; // 1-based position in the file
  type: "mcq" | "written";
  prompt: string;
  options: string[];
  answer: string | null; // as written
  explanation: string;
  modelAnswer: string; // written only
  rubric: string; // written only
  question: CleanQuestion | null; // ready to save
  error: ImportError | null;
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
const LETTERS: Record<string, number> = { "ক": 0, "খ": 1, "গ": 2, "ঘ": 3, a: 0, b: 1, c: 2, d: 3 };

const NUMBERED = /^\s*(?:প্রশ্ন|q(?:uestion)?)?\s*(?:নং|no\.?)?\s*[0-9০-৯]{1,3}\s*[.)।:\-–]\s*(.*)$/iu;
const OPTION = /^\s*[(\[]?\s*([কখগঘ]|[a-d])\s*[)\].।:\-–]\s*(.*)$/iu;
const ANSWER = /^\s*(?:সঠিক\s*)?(?:উত্তর|উঃ|উ:|answer|ans|correct(?:\s*answer)?)(?:\s*[:：ঃ\-–=]\s*|\s+)(.*)$/iu;
const EXPLAIN = /^\s*(?:ব্যাখ্যা|ব্যাখা|explanation|explain|exp)(?:\s*[:：ঃ\-–]\s*|\s+)(.*)$/iu;
const MODEL_ANSWER = /^\s*(?:আদর্শ\s*উত্তর|নমুনা\s*উত্তর|সম্ভাব্য\s*উত্তর|উত্তর(?:\s*সংকেত)?|উঃ|model\s*answer|sample\s*answer|answer|ans)(?:\s*[:：ঃ\-–=]\s*|\s*$)(.*)$/iu;
const RUBRIC = /^\s*(?:নম্বর\s*দেওয়ার\s*নিয়ম|নম্বর\s*দেয়ার\s*নিয়ম|মানবণ্টন|মান\s*বণ্টন|নম্বর\s*বণ্টন|marking(?:\s*guide|\s*scheme)?|rubric)(?:\s*[:：ঃ\-–]\s*|\s*$)(.*)$/iu;
// section headings: short lines that name the kind of questions that follow
const WRITTEN_HEAD = /^(?:[কখগ](?:\s*[-–.)]|\s+)?\s*(?:বিভাগ|অংশ)\s*[:：ঃ\-–]?\s*)?(?:সৃজনশীল|লিখিত|রচনামূলক|কাঠামোবদ্ধ|সংক্ষিপ্ত\s*উত্তর|creative|written|cq|broad|short\s*answer)(?:\s*(?:প্রশ্ন(?:মালা|সমূহ)?|questions?|অংশ|বিভাগ|section|part))?\s*[:：ঃ]?$/iu;
const MCQ_HEAD = /^(?:[কখগ](?:\s*[-–.)]|\s+)?\s*(?:বিভাগ|অংশ)\s*[:：ঃ\-–]?\s*)?(?:বহুনির্বাচনি|বহুনির্বাচনী|এমসিকিউ|mcq|multiple\s*choice)(?:\s*(?:প্রশ্ন(?:মালা|সমূহ)?|questions?|অংশ|বিভাগ|section|part))?\s*[:：ঃ]?$/iu;

/** "written" or "mcq" when the line is a section heading, otherwise null. */
export function sectionHeading(line: string): "mcq" | "written" | null {
  const l = cleanLine(line).replace(/^[#*\s]+|[*\s]+$/g, "").replace(/\s*[(\[][^)\]]*[)\]]\s*$/u, "");
  if (l.length > 60) return null;
  if (WRITTEN_HEAD.test(l)) return "written";
  if (MCQ_HEAD.test(l)) return "mcq";
  return null;
}

// several options on one line: "ক) x  খ) y  গ) z  ঘ) w"
const INLINE_SPLIT = /\s+(?=[(\[]?\s*(?:[খগঘ]|[b-d])\s*[)\].।:]\s)/iu;

function cleanLine(s: string): string {
  return s.replace(/[ ​﻿]/g, " ").replace(/\s+/g, " ").trim();
}

function answerIndex(answer: string, options: string[]): number | null {
  const a = cleanLine(answer).replace(/^[(\[]|[)\].।]$/g, "").trim();
  const letter = a.match(/^([কখগঘ]|[a-d])(?:\s*[)\].।:\-–]|\s|$)/iu);
  if (letter) {
    const i = LETTERS[letter[1]!.toLowerCase()];
    if (i !== undefined && i < options.length) return i;
  }
  const n = toAscii(a).match(/^([1-4])(?:\D|$)/);
  if (n) return Number(n[1]) - 1;
  // the answer written out as text
  const byText = options.findIndex((o) => o.toLowerCase() === a.toLowerCase());
  return byText >= 0 ? byText : null;
}

/** Splits text into question blocks (MCQ and, after a heading, written) and checks each one. */
export function parseQuestionText(text: string): ImportBlock[] {
  const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  const numbered = lines.filter((l) => NUMBERED.test(l) && !OPTION.test(l)).length >= 2;

  interface Raw {
    type: "mcq" | "written";
    head: string[]; options: string[]; answer: string | null; explanation: string[];
    model: string[]; rubric: string[]; hasAnswer: boolean;
    stage: "head" | "options" | "after" | "model" | "rubric" | "explain";
  }
  const raws: Raw[] = [];
  let cur: Raw | null = null;
  let mode: "mcq" | "written" = "mcq";
  const start = (first: string) => {
    cur = { type: mode, head: first ? [first] : [], options: [], answer: null, explanation: [], model: [], rubric: [], hasAnswer: false, stage: "head" };
    raws.push(cur);
  };

  for (const line of lines) {
    const section = sectionHeading(line);
    if (section) {
      mode = section;
      cur = null;
      continue;
    }
    const num = line.match(NUMBERED);
    const c = cur as Raw | null;

    if (mode === "written") {
      const model = line.match(MODEL_ANSWER);
      const rub = line.match(RUBRIC);
      const exp = line.match(EXPLAIN);
      if (num && !OPTION.test(line)) { start(num[1]!.trim()); continue; }
      if (!c) { start(line); continue; }
      if (rub && c.stage !== "head") { c.stage = "rubric"; if (rub[1]!.trim()) c.rubric.push(rub[1]!.trim()); continue; }
      if (exp && c.stage !== "head") { c.stage = "explain"; if (exp[1]!.trim()) c.explanation.push(exp[1]!.trim()); continue; }
      if (model && c.stage === "head") { c.stage = "model"; c.hasAnswer = true; if (model[1]!.trim()) c.model.push(model[1]!.trim()); continue; }
      if (c.stage === "head") c.head.push(line);
      else if (c.stage === "model") c.model.push(line);
      else if (c.stage === "rubric") c.rubric.push(line);
      else c.explanation.push(line);
      continue;
    }

    const ans = line.match(ANSWER);
    const exp = line.match(EXPLAIN);
    const opt = line.match(OPTION);

    if (num && !opt && (numbered || !c || c.stage === "after")) {
      start(num[1]!.trim());
      continue;
    }
    if (ans && c) {
      c.answer = ans[1]!.trim();
      c.stage = "after";
      continue;
    }
    if (exp && c) {
      c.explanation.push(exp[1]!.trim());
      c.stage = "after";
      continue;
    }
    if (opt && c && c.stage !== "after") {
      for (const part of line.split(INLINE_SPLIT)) {
        const m = part.match(OPTION);
        if (m) c.options.push(m[2]!.trim());
      }
      c.stage = "options";
      continue;
    }
    // a plain line
    if (!c) start(line);
    else if (c.stage === "after") {
      // with numbered questions, extra lines belong to the explanation;
      // without numbers, a plain line after a finished question starts the next one
      if (numbered) c.explanation.push(line);
      else start(line);
    } else if (c.stage === "options") {
      // all 4 options are there and no answer line: this line is the next question
      if (c.options.length >= MCQ_OPTION_COUNT) start(line);
      else c.options[c.options.length - 1] += ` ${line}`;
    }
    else c.head.push(line);
  }

  return raws.map((r, i) => {
    const explanation = r.explanation.join("\n").trim();
    if (r.type === "written") {
      const prompt = r.head.join("\n").trim();
      const modelAnswer = r.model.join("\n").trim();
      const rubric = r.rubric.join("\n").trim();
      const block: ImportBlock = {
        index: i + 1, type: "written", prompt, options: [], answer: null, explanation, modelAnswer, rubric, question: null, error: null,
      };
      if (!prompt) return { ...block, error: "noPrompt" };
      if (!modelAnswer) return { ...block, error: "noModelAnswer" };
      const q = cleanQuestion({ type: "written", prompt, explanation, model_answer: modelAnswer, rubric, difficulty: "medium" });
      return q ? { ...block, question: q } : { ...block, error: "noPrompt" };
    }
    let head = r.head;
    let options = r.options;
    // Word's automatic list letters are lost on copy: the last 4 plain lines are the options
    if (options.length === 0 && head.length > MCQ_OPTION_COUNT) {
      options = head.slice(-MCQ_OPTION_COUNT);
      head = head.slice(0, -MCQ_OPTION_COUNT);
    }
    const prompt = head.join("\n").trim();
    const block: ImportBlock = {
      index: i + 1, type: "mcq", prompt, options, answer: r.answer, explanation, modelAnswer: "", rubric: "", question: null, error: null,
    };
    if (!prompt) return { ...block, error: "noPrompt" };
    if (options.length !== MCQ_OPTION_COUNT) return { ...block, error: "optionCount" };
    if (!r.answer) return { ...block, error: "noAnswer" };
    const ci = answerIndex(r.answer, options);
    if (ci === null) return { ...block, error: "badAnswer" };
    const q = cleanQuestion({
      type: "mcq", prompt, options, correct_index: ci, explanation,
      model_answer: "", rubric: "", difficulty: "medium",
    });
    if (!q) return { ...block, error: new Set(options.map((o) => o.toLowerCase())).size < options.length ? "sameOptions" : "noPrompt" };
    return { ...block, question: q };
  });
}

/** Checks one question read by the AI from a PDF, in the same shape as the text import. */
export function importBlockFromParts(
  index: number, prompt: string, options: string[], correctIndex: number | null, explanation: string,
): ImportBlock {
  const p = cleanLine(prompt);
  const opts = options.map(cleanLine).filter(Boolean);
  const block: ImportBlock = {
    index, type: "mcq", prompt: p, options: opts, answer: correctIndex !== null && correctIndex >= 0 ? String(correctIndex + 1) : null,
    explanation: explanation.trim(), modelAnswer: "", rubric: "", question: null, error: null,
  };
  if (!p) return { ...block, error: "noPrompt" };
  if (opts.length !== MCQ_OPTION_COUNT) return { ...block, error: "optionCount" };
  if (correctIndex === null || correctIndex < 0) return { ...block, error: "noAnswer" };
  if (correctIndex >= opts.length) return { ...block, error: "badAnswer" };
  const q = cleanQuestion({ type: "mcq", prompt: p, options: opts, correct_index: correctIndex, explanation, model_answer: "", rubric: "", difficulty: "medium" });
  if (!q) return { ...block, error: "sameOptions" };
  return { ...block, question: q };
}

// ------------------------------------------------- class / subject / chapter lines ----

export interface ImportSection {
  classLevel: number | null; // from a "শ্রেণি: ৯" line, else null (use the form)
  subject: string | null; // from a "বিষয়: …" line
  chapter: string | null; // from an "অধ্যায়: …" line
  text: string; // the questions under these lines
}

const CLASS_LINE = /^\s*(?:শ্রেণি|শ্রেণী|ক্লাস|class)\s*[:：ঃ\-–]\s*(.+?)\s*$/iu;
const YA = "(?:য়|য়)"; // য় is written two ways
const SUBJECT_LINE = new RegExp(`^\\s*(?:বিষ${YA}|subject)\\s*[:：ঃ\\-–]\\s*(.+?)\\s*$`, "iu");
const CHAPTER_LINE = new RegExp(`^\\s*(?:অধ্যা${YA}|chapter)\\s*[:：ঃ\\-–]\\s*(.+?)\\s*$`, "iu");

/** "৯", "নবম", "9", "Class 9" → 9 (6 to 12), else null. */
export function classFromText(s: string): number | null {
  const words: Record<string, number> = { "ষষ্ঠ": 6, "সপ্তম": 7, "অষ্টম": 8, "নবম": 9, "দশম": 10, "একাদশ": 11, "দ্বাদশ": 12 };
  for (const [w, n] of Object.entries(words)) if (s.includes(w)) return n;
  const d = toAscii(s).match(/\d{1,2}/);
  const n = d ? Number(d[0]) : NaN;
  return n >= 6 && n <= 12 ? n : null;
}

/**
 * Splits a Word file / pasted text at "শ্রেণি:", "বিষয়:" and "অধ্যায়:" lines. Each value
 * holds until the next line of the same kind, so one file can hold many chapters. A file with
 * none of these lines is one section that uses the class, subject and chapter picked in the form.
 * Each section starts with MCQs; write "সৃজনশীল প্রশ্ন" again in each chapter that has them.
 */
export function splitImportSections(text: string): ImportSection[] {
  const out: ImportSection[] = [];
  let cur: ImportSection = { classLevel: null, subject: null, chapter: null, text: "" };
  const flush = () => {
    if (cur.text.trim()) out.push(cur);
  };
  for (const line of text.split(/\r?\n/)) {
    const c = line.match(CLASS_LINE);
    const s = line.match(SUBJECT_LINE);
    const ch = line.match(CHAPTER_LINE);
    if (c || s || ch) {
      flush();
      cur = {
        classLevel: c ? classFromText(c[1]!) : cur.classLevel,
        subject: s ? s[1]!.trim() : cur.subject,
        chapter: ch ? ch[1]!.trim() : s || c ? null : cur.chapter,
        text: "",
      };
      continue;
    }
    cur.text += line + "\n";
  }
  flush();
  return out;
}

/** Loose match of a subject name typed in a file against the real names ("বাংলা ১ম পত্র" = "বাংলা প্রথম পত্র"). */
export function subjectKey(s: string): string {
  return toAscii(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/প্রথম|1st|first/g, "1").replace(/দ্বিতী\u09AF\u09BC|2nd|second/g, "2")
    .replace(/1\s*ম/g, "1").replace(/2\s*\u09AF\u09BC/g, "2")
    .replace(/\(.*?\)/g, "")
    .replace(/[\s.\-–_:ঃ]+/g, "");
}

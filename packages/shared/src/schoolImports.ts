/**
 * Excel lists for the school portal, in the same layout as the sample files:
 * the class routine (one sheet per section), the academic calendar, an exam
 * routine and an exam's marks. Every parser only reads; the server checks again.
 */
export type GroupCode = "science" | "commerce" | "arts";

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return isoDate(v) ?? "";
  return String(v).trim();
};
const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
const int = (s: string) => {
  const t = toAscii(s).replace(/[^\d]/g, "");
  return t ? Number(t) : NaN;
};
function isoDate(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
/** 2027-06-14, 14/06/2027, 14-06-2027, a Date cell or an Excel day number -> 2027-06-14. */
export function toIsoDay(v: unknown): string | null {
  if (v instanceof Date) return isoDate(v);
  if (typeof v === "number" && v > 20000 && v < 80000) return isoDate(new Date(Date.UTC(1899, 11, 30) + v * 86400000));
  const s = toAscii(cell(v));
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return valid(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return valid(+m[3]!, +m[2]!, +m[1]!);
  return null;
}
function valid(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? isoDate(dt) : null;
}
/** 08:00, ৮:০০, 8.30, a Date cell or an Excel day fraction -> 08:00. */
export function toHhmm(v: unknown): string | null {
  if (v instanceof Date) return `${String(v.getUTCHours()).padStart(2, "0")}:${String(v.getUTCMinutes()).padStart(2, "0")}`;
  if (typeof v === "number" && v >= 0 && v < 1) {
    const mins = Math.round(v * 1440);
    return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  }
  const m = /^(\d{1,2})[:.](\d{2})/.exec(toAscii(cell(v)));
  if (!m || +m[1]! > 23 || +m[2]! > 59) return null;
  return `${m[1]!.padStart(2, "0")}:${m[2]}`;
}

const GROUP_WORDS: [GroupCode, RegExp][] = [
  ["science", /^(বিজ্ঞান|science)$/i],
  ["commerce", /^(ব্যবসায়\s*শিক্ষা|ব্যবসায়|ব্যবসা|business|commerce)$/i],
  ["arts", /^(মানবিক|humanities|arts)$/i],
];
export function groupFromText(s: string): GroupCode | null {
  const t = s.trim();
  return GROUP_WORDS.find(([, re]) => re.test(t))?.[0] ?? null;
}

function findHeader(rows: string[][], ...needs: RegExp[]) {
  return rows.findIndex((r) => needs.every((re) => r.some((c) => re.test(c))));
}
function columns<C extends string>(header: string[], list: [C, RegExp][]): Partial<Record<C, number>> {
  const at: Partial<Record<C, number>> = {};
  header.forEach((h, i) => {
    const hit = list.find(([c, re]) => at[c] === undefined && re.test(h));
    if (hit) at[hit[0]] = i;
  });
  return at;
}

// ---------------------------------------------------------------- routine ----
export interface RoutineCellIn { weekday: number; period: number; subject: string; teacher?: string; room?: string; group?: GroupCode }
export interface RoutineSectionIn { sheet: string; class: number; section: string; cells: RoutineCellIn[] }
export interface RoutineParse { sections: RoutineSectionIn[]; skipped: string[] }

const DAYS: [number, RegExp][] = [
  [6, /^(শনি|sat)/i], [0, /^(রবি|sun)/i], [1, /^(সোম|mon)/i], [2, /^(মঙ্গল|tue)/i], [3, /^(বুধ|wed)/i], [4, /^(বৃহস্পতি|thu)/i],
];
const BREAK = /টিফিন|বিরতি|break|tiffin|lunch/i;
const roomOf = (s: string) => s.replace(/^(কক্ষ|রুম|room)\s*[:：]?\s*/i, "").trim().slice(0, 20);

/** "পদার্থবিজ্ঞান\nশিক্ষক\nকক্ষ ৩০১", or one block per group: "বিজ্ঞান: পদার্থবিজ্ঞান\nশিক্ষক\nকক্ষ ৩০১\nব্যবসায় শিক্ষা: হিসাববিজ্ঞান…". */
export function parseRoutineCell(text: string): Omit<RoutineCellIn, "weekday" | "period">[] {
  const lines = text.split(/\r?\n|\s*\|\s*/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length || BREAK.test(lines[0]!)) return [];
  const blocks: { group?: GroupCode; lines: string[] }[] = [];
  for (const l of lines) {
    const m = /^([^:：]{2,20})\s*[:：]\s*(.+)$/.exec(l);
    const g = m ? groupFromText(m[1]!) : null;
    if (g) blocks.push({ group: g, lines: [m![2]!] });
    else if (blocks.length) blocks[blocks.length - 1]!.lines.push(l);
    else blocks.push({ lines: [l] });
  }
  return blocks.map((b) => ({
    subject: b.lines[0]!.slice(0, 60),
    ...(b.lines[1] ? { teacher: b.lines[1] } : {}),
    ...(b.lines[2] ? { room: roomOf(b.lines[2]) } : {}),
    ...(b.group ? { group: b.group } : {}),
  }));
}

/** Every sheet named like "৯-ক" or "9-ক" is one section's week; other sheets are skipped. */
export function parseRoutineBook(sheets: { sheet: string; data: unknown[][] }[]): RoutineParse {
  const out: RoutineParse = { sections: [], skipped: [] };
  for (const s of sheets) {
    const m = /^\s*([০-৯\d]{1,2})\s*(?:ম|য়|ষ্ঠ|র্থ|th)?\s*[-–_ ]\s*(.{1,20}?)\s*$/.exec(s.sheet);
    const klass = m ? int(m[1]!) : NaN;
    if (!m || !(klass >= 6 && klass <= 12)) { out.skipped.push(s.sheet); continue; }
    const rows = s.data.map((r) => (Array.isArray(r) ? r.map(cell) : []));
    const h = findHeader(rows, /^(দিন|বার|day)$/i);
    if (h < 0) { out.skipped.push(s.sheet); continue; }
    const header = rows[h]!;
    const periodOf: (number | null)[] = [];
    let n = 0;
    header.forEach((c, i) => { periodOf[i] = i === 0 || !c || BREAK.test(c) ? null : ++n; });
    const cells: RoutineCellIn[] = [];
    for (const r of rows.slice(h + 1)) {
      const day = DAYS.find(([, re]) => re.test(r[0] ?? ""))?.[0];
      if (day === undefined) continue;
      r.forEach((c, i) => {
        const p = periodOf[i];
        if (!p || !c) return;
        for (const x of parseRoutineCell(c)) cells.push({ weekday: day, period: p, ...x });
      });
    }
    out.sections.push({ sheet: s.sheet, class: klass, section: m[2]!.trim(), cells });
  }
  return out;
}

// --------------------------------------------------------------- calendar ----
export type CalendarKindIn = "holiday" | "exam" | "event";
export interface CalendarRowIn { line: number; title: string; starts: string; ends: string; kind: CalendarKindIn }
export interface CalendarParse { rows: CalendarRowIn[]; problems: { line: number; reason: "title" | "date" }[]; missing: boolean }

export function parseCalendarRows(sheet: unknown[][]): CalendarParse {
  const rows = sheet.map((r) => (Array.isArray(r) ? r : []));
  const text = rows.map((r) => r.map(cell));
  const h = findHeader(text, /উপলক্ষ|শিরোনাম|বিষয়|title|event|occasion|নাম/i, /শুরু|start|from|তারিখ|date/i);
  if (h < 0) return { rows: [], problems: [], missing: true };
  const at = columns(text[h]!, [
    ["title", /উপলক্ষ|শিরোনাম|বিষয়|title|event|occasion|নাম/i],
    ["starts", /শুরু|start|from|তারিখ|date/i],
    ["ends", /শেষ|end|to|পর্যন্ত/i],
    ["kind", /ধরন|kind|type/i],
  ] as ["title" | "starts" | "ends" | "kind", RegExp][]);
  const out: CalendarParse = { rows: [], problems: [], missing: false };
  rows.slice(h + 1).forEach((r, k) => {
    const line = h + k + 2;
    if (r.every((c) => !cell(c))) return;
    const title = cell(r[at.title!]).slice(0, 120);
    const starts = toIsoDay(r[at.starts!]);
    const ends = at.ends !== undefined ? toIsoDay(r[at.ends]) ?? starts : starts;
    if (title.length < 2) return out.problems.push({ line, reason: "title" });
    if (!starts || !ends || ends < starts) return out.problems.push({ line, reason: "date" });
    const k2 = at.kind !== undefined ? cell(r[at.kind]) : "";
    const kind: CalendarKindIn = /ছুটি|holiday|বন্ধ/i.test(k2) ? "holiday" : /পরীক্ষা|exam/i.test(k2) ? "exam" : k2 ? "event" : "holiday";
    out.rows.push({ line, title, starts, ends, kind });
  });
  return out;
}

// ----------------------------------------------------------- exam routine ----
export interface PaperRowIn { line: number; class: number; section: string; subject: string; full: number; pass: number; date?: string; time?: string; room?: string; group?: GroupCode }
export interface PaperParse { rows: PaperRowIn[]; problems: { line: number; reason: "class" | "section" | "subject" | "marks" }[]; missing: boolean }

export function parseExamPapers(sheet: unknown[][]): PaperParse {
  const rows = sheet.map((r) => (Array.isArray(r) ? r : []));
  const text = rows.map((r) => r.map(cell));
  const h = findHeader(text, /শ্রেণি|শ্রেণী|class/i, /বিষয়|subject/i);
  if (h < 0) return { rows: [], problems: [], missing: true };
  type C = "class" | "section" | "subject" | "full" | "pass" | "date" | "time" | "room" | "group";
  const at = columns<C>(text[h]!, [
    ["class", /শ্রেণি|শ্রেণী|^class/i], ["section", /শাখা|section/i], ["group", /বিভাগ|group/i], ["subject", /বিষয়|subject/i],
    ["full", /পূর্ণ|full|মোট/i], ["pass", /পাস|pass/i], ["date", /তারিখ|date/i], ["time", /সময়|time/i], ["room", /কক্ষ|রুম|room/i],
  ]);
  const out: PaperParse = { rows: [], problems: [], missing: at.section === undefined };
  if (out.missing) return out;
  rows.slice(h + 1).forEach((r, k) => {
    const line = h + k + 2;
    if (r.every((c) => !cell(c))) return;
    const klass = int(cell(r[at.class!]));
    const section = cell(r[at.section!]).slice(0, 20);
    const subject = cell(r[at.subject!]).slice(0, 60);
    const full = at.full !== undefined && cell(r[at.full]) ? int(cell(r[at.full])) : 100;
    const pass = at.pass !== undefined && cell(r[at.pass]) ? int(cell(r[at.pass])) : 33;
    if (!(klass >= 6 && klass <= 12)) return out.problems.push({ line, reason: "class" });
    if (!section) return out.problems.push({ line, reason: "section" });
    if (!subject) return out.problems.push({ line, reason: "subject" });
    if (!(full >= 1 && full <= 200) || !(pass >= 0 && pass <= full)) return out.problems.push({ line, reason: "marks" });
    const date = at.date !== undefined ? toIsoDay(r[at.date]) : null;
    const time = at.time !== undefined ? toHhmm(r[at.time]) : null;
    const room = at.room !== undefined ? roomOf(cell(r[at.room])) : "";
    const group = at.group !== undefined ? groupFromText(cell(r[at.group])) : null;
    out.rows.push({ line, class: klass, section, subject, full, pass,
      ...(date ? { date } : {}), ...(time ? { time } : {}), ...(room ? { room } : {}), ...(group ? { group } : {}) });
  });
  return out;
}

// ------------------------------------------------------------------ marks ----
export interface MarkIn { roll: number; subject: string; marks: number | null; absent: boolean }
export interface MarksParse { marks: MarkIn[]; subjects: string[]; problems: { line: number; subject: string }[]; missing: boolean }
const ABSENT = /^(অ|অনু|অনুপস্থিত|absent|ab|a)$/i;

/** Roll, (name), then one column per subject; "অ" or "absent" marks an absent student. */
export function parseMarksSheet(sheet: unknown[][]): MarksParse {
  const rows = sheet.map((r) => (Array.isArray(r) ? r.map(cell) : []));
  const h = findHeader(rows, /রোল|roll/i);
  if (h < 0) return { marks: [], subjects: [], problems: [], missing: true };
  const header = rows[h]!;
  const rollAt = header.findIndex((c) => /রোল|roll/i.test(c));
  const subjectCols = header.map((c, i) => ({ c, i })).filter(({ c, i }) => i !== rollAt && c && !/^(নাম|শিক্ষার্থীর নাম|name|মোট|total|gpa|জিপিএ|গ্রেড|grade|ক্রম|sl|মন্তব্য|remarks?)$/i.test(c));
  const out: MarksParse = { marks: [], subjects: subjectCols.map((x) => x.c), problems: [], missing: subjectCols.length === 0 };
  rows.slice(h + 1).forEach((r, k) => {
    const line = h + k + 2;
    const roll = int(r[rollAt] ?? "");
    if (!(roll >= 1 && roll <= 999)) return;
    for (const { c, i } of subjectCols) {
      const v = r[i] ?? "";
      if (!v) continue;
      if (ABSENT.test(v)) { out.marks.push({ roll, subject: c, marks: null, absent: true }); continue; }
      const n = Number(toAscii(v).replace(/[^\d.]/g, ""));
      if (!/\d/.test(toAscii(v)) || !Number.isFinite(n)) { out.problems.push({ line, subject: c }); continue; }
      out.marks.push({ roll, subject: c, marks: n, absent: false });
    }
  });
  return out;
}

/**
 * The school's student list from Excel (or copied cells pasted as text):
 * one header row, then one student per row. Headers may be Bangla or English,
 * in any order; guardian mobile columns may repeat (up to 3).
 */
export interface RosterRow { class: number; section: string; roll: number; name: string; code?: string; group?: string; shift?: "morning" | "day"; phones: string[] }
export interface RosterParse { rows: RosterRow[]; problems: { line: number; reason: "class" | "section" | "roll" | "name" }[]; missing: string[] }

type Col = "class" | "section" | "roll" | "name" | "code" | "group" | "phone" | "shift";
const HEADERS: [Col, RegExp][] = [
  ["code", /স্কুল\s*আইডি|school\s*id|^id$|আইডি/i],
  ["shift", /শিফট|শিফ্ট|shift/i],
  ["phone", /মোবাইল|ফোন|phone|mobile|অভিভাবক|guardian/i],
  ["class", /শ্রেণি|শ্রেণী|ক্লাস|^class/i],
  ["section", /শাখা|section/i],
  ["roll", /রোল|roll/i],
  ["group", /বিভাগ|group/i],
  ["name", /নাম|name/i],
];
const GROUPS: [string, RegExp][] = [
  ["science", /বিজ্ঞান|science/i],
  ["commerce", /ব্যবসা|business|commerce/i],
  ["arts", /মানবিক|humanities|arts/i],
];

/** "শিফট" column: প্রভাতি / প্রভাতী / সকাল / morning, দিবা / দুপুর / day. */
export function shiftFromText(v: string): "morning" | "day" | undefined {
  if (/প্রভাত|সকাল|morning/i.test(v)) return "morning";
  if (/দিবা|দুপুর|^day|day\s*shift/i.test(v.trim())) return "day";
  return undefined;
}

const cell = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
const int = (s: string) => {
  const t = toAscii(s).replace(/[^\d]/g, "");
  return t ? Number(t) : NaN;
};

/** Splits pasted Excel cells (tab separated, one row per line). */
export function splitPasted(text: string): string[][] {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split("\t"));
}

export function parseRoster(sheet: unknown[][]): RosterParse {
  const rows = sheet.map((r) => (Array.isArray(r) ? r.map(cell) : []));
  const headerAt = rows.findIndex((r) => r.some((c) => /শ্রেণি|শ্রেণী|class/i.test(c)) && r.some((c) => /রোল|roll/i.test(c)));
  if (headerAt < 0) return { rows: [], problems: [], missing: ["class", "section", "roll", "name"] };
  const cols: { col: Col; i: number }[] = [];
  (rows[headerAt] ?? []).forEach((h, i) => {
    const hit = HEADERS.find(([, re]) => re.test(h));
    if (hit && (hit[0] === "phone" || !cols.some((c) => c.col === hit[0]))) cols.push({ col: hit[0], i });
  });
  const missing = (["class", "section", "roll", "name"] as const).filter((k) => !cols.some((c) => c.col === k));
  if (missing.length) return { rows: [], problems: [], missing };
  const at = (r: string[], col: Col) => r[cols.find((c) => c.col === col)!.i] ?? "";
  const out: RosterRow[] = [];
  const problems: RosterParse["problems"] = [];
  rows.slice(headerAt + 1).forEach((r, k) => {
    if (r.every((c) => !c)) return;
    const line = headerAt + k + 2;
    const klass = int(at(r, "class"));
    const roll = int(at(r, "roll"));
    const section = at(r, "section");
    const name = at(r, "name");
    if (!(klass >= 6 && klass <= 12)) return void problems.push({ line, reason: "class" });
    if (!section) return void problems.push({ line, reason: "section" });
    if (!(roll >= 1 && roll <= 999)) return void problems.push({ line, reason: "roll" });
    if (!name) return void problems.push({ line, reason: "name" });
    const g = cols.some((c) => c.col === "group") ? GROUPS.find(([, re]) => re.test(at(r, "group")))?.[0] : undefined;
    const code = cols.some((c) => c.col === "code") ? at(r, "code") : "";
    const shift = cols.some((c) => c.col === "shift") ? shiftFromText(at(r, "shift")) : undefined;
    const phones = cols.filter((c) => c.col === "phone").map((c) => toAscii(r[c.i] ?? "").trim()).filter(Boolean).slice(0, 3);
    out.push({ class: klass, section, roll, name, ...(code ? { code } : {}), ...(g ? { group: g } : {}), ...(shift ? { shift } : {}), phones });
  });
  return { rows: out, problems, missing: [] };
}

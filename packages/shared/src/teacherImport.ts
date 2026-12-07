import { normalizeBdPhone } from "./phone";

/**
 * The school's teacher list from Excel (or copied cells): one header row, then
 * one teacher per row. Only the name and mobile number are needed; a password
 * column is optional (otherwise the teacher sets one with a code on first login).
 * Other columns (designation, subjects, shift...) are kept for display only.
 */
export interface TeacherRow { line: number; name: string; phone: string; password?: string; designation?: string }
export interface TeacherParse { rows: TeacherRow[]; problems: { line: number; reason: "name" | "phone" | "duplicate" }[]; missing: ("name" | "phone")[] }

type Col = "name" | "phone" | "password" | "designation";
const HEADERS: [Col, RegExp][] = [
  ["password", /পাসওয়ার্ড|password/i],
  ["phone", /মোবাইল|ফোন|phone|mobile/i],
  ["designation", /পদবি|পদবী|designation|post/i],
  ["name", /নাম|name/i],
];
const cell = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export function parseTeachers(sheet: unknown[][]): TeacherParse {
  const rows = sheet.map((r) => (Array.isArray(r) ? r.map(cell) : []));
  const headerAt = rows.findIndex((r) => r.some((c) => /নাম|name/i.test(c)) && r.some((c) => /মোবাইল|ফোন|phone|mobile/i.test(c)));
  if (headerAt < 0) return { rows: [], problems: [], missing: ["name", "phone"] };
  const at: Partial<Record<Col, number>> = {};
  (rows[headerAt] ?? []).forEach((h, i) => {
    const hit = HEADERS.find(([, re]) => re.test(h));
    if (hit && at[hit[0]] === undefined) at[hit[0]] = i;
  });
  const missing = (["name", "phone"] as const).filter((c) => at[c] === undefined);
  if (missing.length) return { rows: [], problems: [], missing: [...missing] };
  const out: TeacherRow[] = [];
  const problems: TeacherParse["problems"] = [];
  const seen = new Set<string>();
  rows.slice(headerAt + 1).forEach((r, k) => {
    const line = headerAt + k + 2;
    if (r.every((c) => !c)) return;
    const name = (r[at.name!] ?? "").slice(0, 120);
    const phone = normalizeBdPhone(r[at.phone!] ?? "");
    if (!name) return problems.push({ line, reason: "name" });
    if (!phone) return problems.push({ line, reason: "phone" });
    if (seen.has(phone)) return problems.push({ line, reason: "duplicate" });
    seen.add(phone);
    const password = at.password !== undefined ? r[at.password] || undefined : undefined;
    const designation = at.designation !== undefined ? r[at.designation] || undefined : undefined;
    out.push({ line, name, phone, ...(password ? { password } : {}), ...(designation ? { designation } : {}) });
  });
  return { rows: out, problems, missing: [] };
}

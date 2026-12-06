/** One row of admin_students(): a student as the RBC admin sees them. */
export interface AdminStudentRow {
  id: string;
  name: string | null;
  code: string | null;
  phone: string | null;
  email: string | null;
  class_id: number | null;
  version: string | null;
  group_code: string | null;
  school: string | null;
  school_on_lms: boolean;
  active: boolean;
  enrolled: boolean;
  joined_at: string;
  blocked_until: string | null;
  devices: number;
  exams: number;
  last_exam_at: string | null;
  subjects_until: string | null;
  live_until: string | null;
  prep_until: string | null;
}

/** The filter of the student list, from the URL (?class=9&q=...). */
export function studentFilter(params: URLSearchParams): { classId: number | null; q: string } {
  const c = Number(params.get("class"));
  return {
    classId: Number.isInteger(c) && c >= 6 && c <= 12 ? c : null,
    // Bangla digits become 0-9, so "০১৭..." finds the mobile number and the student ID.
    q: (params.get("q") ?? "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).trim().slice(0, 60),
  };
}

/** The same filter as a query string for the download links ("?students=1&class=9&q=..."). */
export function studentQuery(f: { classId: number | null; q: string }): string {
  const p = new URLSearchParams({ students: "1" });
  if (f.classId) p.set("class", String(f.classId));
  if (f.q) p.set("q", f.q);
  return `?${p.toString()}`;
}

export interface SettingRow { key: string; kind: "bool" | "int"; min: number | null; max: number | null; value: boolean | number }
export interface PackageRow { id: string; service: string; name_bn: string; name_en: string; price: number; active: boolean }

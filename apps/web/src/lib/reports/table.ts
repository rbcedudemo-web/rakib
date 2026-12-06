import "server-only";
import { formatBdPhone, isUuid, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { scoreText } from "@/lib/exam";
import type { LessonResultRow, OverviewRow } from "@/lib/marking/types";
import type { MyHomework, SchoolStudentRow } from "@/lib/school/types";
import { studentFilter, type AdminStudentRow } from "@/lib/admin/students";

interface Attempt { subject_bn: string; subject_en: string; sequence: number; lesson_title: string; submitted_at: string; attempt_no: number; score: number | null; max_score: number; percent: number | null; pending: boolean }

export type ReportKind = { kind: "mine" } | { kind: "overview" } | { kind: "lesson"; lessonId: string } | { kind: "mySchool" } | { kind: "school" }
  | { kind: "students"; classId: number | null; q: string };

export interface ReportTable {
  title: string;
  subtitle: string;
  file: string;
  header: string[];
  rows: string[][];
}

/**
 * Which table the URL asks for: ?lesson=<id> (RBC staff), ?all=1 (RBC staff overview), ?school=1 (school staff:
 * students' homework), ?part=school (a student's homework marks), nothing (a student's own exams).
 */
export function reportKind(params: URLSearchParams): ReportKind | null {
  const lesson = params.get("lesson");
  if (lesson) return isUuid(lesson) ? { kind: "lesson", lessonId: lesson } : null;
  if (params.get("all") === "1") return { kind: "overview" };
  if (params.get("students") === "1") return { kind: "students", ...studentFilter(params) };
  if (params.get("school") === "1") return { kind: "school" };
  if (params.get("part") === "school") return { kind: "mySchool" };
  return { kind: "mine" };
}

/**
 * The rows for a download (Excel) or a print (PDF). The database decides what the
 * signed-in person may see; returns null when they may not see it.
 */
export async function loadReportTable(k: ReportKind): Promise<ReportTable | null> {
  const session = await getSession();
  if (!session) return null;
  const { t, locale } = await getT();
  const bn = locale === "bn";
  const num = (n: number | string | null) => (n === null ? "" : bn ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const now = when.format(new Date());
  const day2 = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Dhaka" });
  const day = new Date().toISOString().slice(0, 10);
  const name = session.profile.full_name ?? "";
  const supabase = await createClient();

  if (k.kind === "lesson") {
    const [{ data, error }, { data: lesson }] = await Promise.all([
      supabase.rpc("lesson_results", { p_lesson_id: k.lessonId }),
      supabase.from("lessons").select("title, subjects(name_bn, name_en)").eq("id", k.lessonId)
        .maybeSingle<{ title: string; subjects: { name_bn: string; name_en: string } | null }>(),
    ]);
    if (error || !lesson) return null;
    return {
      title: `${t("results.lessonTitle")}: ${lesson.title}`,
      subtitle: [lesson.subjects ? (bn ? lesson.subjects.name_bn : lesson.subjects.name_en) : "", now].filter(Boolean).join(" · "),
      file: `lesson-results-${day}`,
      header: [t("report.col.student"), t("report.csv.code"), t("report.col.best"), t("report.csv.max"), "%", t("report.col.attempts"), t("report.col.last"), t("report.csv.status")],
      rows: ((data ?? []) as LessonResultRow[]).map((r) => [
        r.student_name ?? "", r.student_code ?? "", num(scoreText(r.best_score)), num(scoreText(r.best_max)), num(r.best_percent),
        num(r.attempts), when.format(new Date(r.last_at)), r.pending ? t("report.pending") : "",
      ]),
    };
  }
  if (k.kind === "overview") {
    const { data, error } = await supabase.rpc("results_overview", {});
    if (error) return null;
    return {
      title: t("results.title"),
      subtitle: [name, now].filter(Boolean).join(" · "),
      file: `all-results-${day}`,
      header: [t("class.label"), t("report.csv.version"), t("report.csv.subject"), t("report.col.lesson"), t("report.col.students"), t("report.col.attempts"), t("report.col.average"), t("report.col.waiting")],
      rows: ((data ?? []) as OverviewRow[]).map((r) => [
        num(r.class_id), t(`version.${r.version}` as MessageKey), bn ? r.subject_bn : r.subject_en, `${num(r.sequence)}. ${r.lesson_title}`,
        num(r.students), num(r.attempts), r.avg_best_percent === null ? "" : `${num(r.avg_best_percent)}%`, num(r.pending),
      ]),
    };
  }
  if (k.kind === "students") {
    const { data, error } = await supabase.rpc("admin_students", { p_class: k.classId, p_search: k.q || null });
    if (error) return null;
    const date = (d: string | null) => (d ? day2.format(new Date(`${d.length === 10 ? `${d}T12:00:00+06:00` : d}`)) : "");
    return {
      title: t("admin.students.title"),
      subtitle: [k.classId ? `${t("class.label")} ${num(k.classId)}` : t("admin.students.allClasses"), k.q, now].filter(Boolean).join(" · "),
      file: `students-${day}`,
      header: [
        t("report.col.student"), t("report.csv.code"), t("admin.students.col.phone"), t("admin.students.col.email"), t("class.label"),
        t("report.csv.version"), t("admin.students.col.group"), t("admin.students.col.school"),
        `${t("home.rbcSubjects")} (${t("admin.students.col.until")})`, `${t("student.live")} (${t("admin.students.col.until")})`,
        `${t("admin.students.col.prep")} (${t("admin.students.col.until")})`,
        t("admin.students.col.joined"), t("admin.students.col.exams"), t("admin.students.col.lastExam"), t("admin.students.col.devices"), t("admin.students.col.status"),
      ],
      rows: ((data ?? []) as AdminStudentRow[]).map((r) => [
        r.name ?? "", r.code ?? "", r.phone ? formatBdPhone(r.phone) : "", r.email ?? "", r.class_id ? num(r.class_id) : "",
        r.version ? t(`version.${r.version}` as MessageKey) : "", r.group_code ? t(`group.${r.group_code}` as MessageKey) : "", r.school ?? "",
        date(r.subjects_until), date(r.live_until), date(r.prep_until),
        date(r.joined_at), num(r.exams), date(r.last_exam_at), num(r.devices),
        !r.active ? t("admin.students.off") : r.blocked_until ? t("admin.students.blocked", { date: date(r.blocked_until) }) : !r.enrolled ? t("admin.students.notEnrolled") : t("admin.students.on"),
      ]),
    };
  }
  if (k.kind === "school") {
    const { data, error } = await supabase.rpc("school_students");
    if (error) return null;
    return {
      title: t("school.students.title"),
      subtitle: [name, now].filter(Boolean).join(" · "),
      file: `school-students-${day}`,
      header: [t("report.col.student"), t("report.csv.code"), t("class.label"), t("school.students.submitted"), t("school.students.avg")],
      rows: ((data ?? []) as SchoolStudentRow[]).map((r) => [
        r.name ?? "", r.code ?? "", num(r.class_id), `${num(r.submitted)} / ${num(r.given)}`, r.avg_percent === null ? "" : `${num(r.avg_percent)}%`,
      ]),
    };
  }
  if (k.kind === "mySchool") {
    const [{ data, error }, { data: school }] = await Promise.all([supabase.rpc("my_homework"), supabase.rpc("my_school")]);
    if (error) return null;
    return {
      title: `${t("report.title")}: ${t("home.lms")}`,
      subtitle: [name, (school as { name?: string } | null)?.name, now].filter(Boolean).join(" · "),
      file: `my-school-results-${day}`,
      header: [t("report.csv.subject"), t("school.hw.title"), t("school.hw.due"), t("report.csv.score"), t("report.csv.max"), t("school.hw.comment")],
      rows: ((data ?? []) as MyHomework[]).filter((h) => h.marks !== null).map((h) => [
        h.subject, h.title, when.format(new Date(h.due_at)), num(scoreText(h.marks)), num(scoreText(h.total_marks)), h.feedback ?? "",
      ]),
    };
  }
  const { data, error } = await supabase.rpc("my_report_attempts");
  if (error) return null;
  const code = session.profile.student_code ?? "";
  return {
    title: t("report.title"),
    subtitle: [name, code, now].filter(Boolean).join(" · "),
    file: `my-results-${day}`,
    header: [t("report.csv.subject"), t("report.col.lesson"), t("report.csv.date"), t("report.csv.score"), t("report.csv.max"), "%", t("report.csv.status")],
    rows: ((data ?? []) as Attempt[]).map((r) => [
      bn ? r.subject_bn : r.subject_en, `${num(r.sequence)}. ${r.lesson_title}`, when.format(new Date(r.submitted_at)),
      num(scoreText(r.score)), num(scoreText(r.max_score)), num(r.percent), r.pending ? t("report.pending") : "",
    ]),
  };
}

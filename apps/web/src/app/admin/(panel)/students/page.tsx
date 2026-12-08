import { CLASS_LEVELS, boardExamFor, formatBdPhone, toBanglaDigits, type ClassLevel, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Button, Card } from "@/components/ui";
import { DownloadButtons } from "@/components/reports/StudentReport";
import { studentFilter, studentQuery, type AdminStudentRow } from "@/lib/admin/students";
import { AddStudentLogin, ClearDevices, StudentActive } from "./StudentForms";

export const metadata = { title: "Students" };
export const dynamic = "force-dynamic";

const LIMIT = 1000;

export default async function AdminStudentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filter = studentFilter(new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")));
  const { t, locale } = await getT();
  const bn = locale === "bn";
  const num = (n: number | string) => (bn ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_students", { p_class: filter.classId, p_search: filter.q || null });
  const rows = (data ?? []) as AdminStudentRow[];
  const dateFmt = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });
  const date = (d: string) => dateFmt.format(new Date(d.length === 10 ? `${d}T12:00:00+06:00` : d));
  const input = "min-h-11 rounded-[10px] border border-neutral-300 bg-white px-3 text-sm focus:border-primary-600 focus:outline-none";

  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("admin.students.title")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">{t("admin.students.note")}</p>
      </div>

      <Card className="space-y-3">
        <h2 className="font-bold text-neutral-900">{t("admin.students.add.title")}</h2>
        <p className="text-sm text-neutral-600">{t("admin.students.add.note")}</p>
        <AddStudentLogin />
      </Card>

      <Card className="space-y-3">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="text-sm font-semibold text-neutral-700">
            <span className="mb-1 block">{t("class.label")}</span>
            <select name="class" defaultValue={filter.classId ?? ""} className={input}>
              <option value="">{t("admin.students.allClasses")}</option>
              {CLASS_LEVELS.map((c) => <option key={c} value={c}>{num(c)}</option>)}
            </select>
          </label>
          <label className="min-w-0 flex-1 text-sm font-semibold text-neutral-700">
            <span className="mb-1 block">{t("admin.students.search")}</span>
            <input type="search" name="q" defaultValue={filter.q} maxLength={60} className={`${input} w-full`} />
          </label>
          <Button type="submit">{t("admin.students.find")}</Button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-neutral-700">
            {t("admin.students.count", { n: num(rows.length) })}
            {rows.length >= LIMIT && <span className="ml-2 font-normal text-neutral-500">{t("admin.students.limitNote", { n: num(LIMIT) })}</span>}
          </p>
          {rows.length > 0 && <DownloadButtons query={studentQuery(filter)} t={t} />}
        </div>
      </Card>

      {error ? (
        <Card className="text-accent-700">{t("admin.students.loadFailed")}</Card>
      ) : rows.length === 0 ? (
        <Card className="text-neutral-600">{t("admin.students.empty")}</Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => {
            const board = s.class_id ? boardExamFor(s.class_id as ClassLevel) : null;
            const packages: string[] = [
              s.subjects_until && `${t("home.rbcSubjects")}: ${t("admin.students.until", { date: date(s.subjects_until) })}`,
              s.live_until && `${t("student.live")}: ${t("admin.students.until", { date: date(s.live_until) })}`,
              s.prep_until && `${board ? t(`student.prep.${board}` as MessageKey) : t("admin.students.col.prep")}: ${t("admin.students.until", { date: date(s.prep_until) })}`,
            ].filter((x): x is string => !!x);
            return (
              <li key={s.id}>
                <Card className={s.active ? "space-y-2" : "space-y-2 bg-neutral-50"}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-neutral-900">
                        {s.name ?? "—"}{" "}
                        {!s.active && <Badge tone="red">{t("admin.students.off")}</Badge>}{" "}
                        {s.blocked_until && <Badge tone="amber">{t("admin.students.blocked", { date: date(s.blocked_until) })}</Badge>}{" "}
                        {!s.enrolled && <Badge tone="gray">{t("admin.students.notEnrolled")}</Badge>}
                      </p>
                      <p className="text-sm text-neutral-600">
                        {[s.code, s.phone ? formatBdPhone(s.phone) : null, s.email].filter(Boolean).join(" · ")}
                      </p>
                      {s.class_id && (
                        <p className="text-sm text-neutral-600">
                          {t("class.label")} {num(s.class_id)}
                          {s.version && <> · {t(`version.${s.version}` as MessageKey)}</>}
                          {s.group_code && <> · {t(`group.${s.group_code}` as MessageKey)}</>}
                          {" · "}{s.school ?? t("admin.students.noSchool")}
                        </p>
                      )}
                    </div>
                    <StudentActive studentId={s.id} active={s.active} />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {packages.length === 0
                      ? <Badge tone="gray">{t("admin.students.noPackage")}</Badge>
                      : packages.map((p) => <Badge key={p} tone="green">{p}</Badge>)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                    <span>
                      {t("admin.students.col.joined")}: {date(s.joined_at)} · {t("admin.students.col.exams")}: {num(s.exams)}
                      {s.last_exam_at && <> · {t("admin.students.col.lastExam")}: {date(s.last_exam_at)}</>}
                    </span>
                    <ClearDevices studentId={s.id} count={s.devices} />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

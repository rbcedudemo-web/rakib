import { CLASS_LEVELS, boardExamFor, formatBdPhone, toBanglaDigits, type ClassLevel, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Button, Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { NewToggle, Pager, pageOf } from "@/components/admin/ListTools";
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
  const paging = pageOf(rows.length, sp.page);
  const shown = rows.slice(paging.from, paging.to);
  const pageHref = (p: number) => {
    const q = new URLSearchParams();
    if (filter.classId) q.set("class", String(filter.classId));
    if (filter.q) q.set("q", filter.q);
    if (p > 1) q.set("page", String(p));
    return `/admin/students${q.size ? `?${q}` : ""}`;
  };
  const pager = (
    <Pager {...paging} total={rows.length} href={pageHref} locale={locale}
      label={{ prev: t("admin.page.prev"), next: t("admin.page.next"), range: t("admin.page.range") }} />
  );
  const input = "min-h-11 rounded-[10px] border border-neutral-300 bg-white px-3 text-sm focus:border-primary-600 focus:outline-none";

  return (
    <main className="space-y-4">
      <PageTitle icon="students" title={t("admin.students.title")} note={t("admin.students.note")} />

      <NewToggle label={t("admin.students.newLogin")}>
        <p className="mb-3 text-sm text-neutral-600">{t("admin.students.add.note")}</p>
        <AddStudentLogin />
      </NewToggle>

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
        <AdminBulk kind="students" ids={shown.map((s) => s.id)}>
          <div className="space-y-3">
            <BulkBar actions={["off", "on", "delete"]} warn="admin.bulk.studentWarn" />
            <div className="overflow-x-auto rounded-card border border-neutral-200 bg-white">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-neutral-50 text-xs text-neutral-600">
                  <tr>
                    <th className="w-10 px-3 py-2.5"><span className="sr-only">{t("school.bulk.pick")}</span></th>
                    <th className="px-3 py-2.5 font-semibold">{t("admin.students.col.name")}</th>
                    <th className="px-3 py-2.5 font-semibold">{t("class.label")}</th>
                    <th className="px-3 py-2.5 font-semibold">{t("admin.students.col.school")}</th>
                    <th className="px-3 py-2.5 font-semibold">{t("admin.students.col.package")}</th>
                    <th className="px-3 py-2.5 font-semibold">{t("admin.students.col.joined")}</th>
                    <th className="px-3 py-2.5 font-semibold">{t("admin.students.col.exams")}</th>
                    <th className="px-3 py-2.5 font-semibold">{t("admin.students.col.actions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {shown.map((s) => {
                    const board = s.class_id ? boardExamFor(s.class_id as ClassLevel) : null;
                    const packages: string[] = [
                      s.subjects_until && `${t("home.rbcSubjects")}: ${t("admin.students.until", { date: date(s.subjects_until) })}`,
                      s.live_until && `${t("student.live")}: ${t("admin.students.until", { date: date(s.live_until) })}`,
                      s.prep_until && `${board ? t(`student.prep.${board}` as MessageKey) : t("admin.students.col.prep")}: ${t("admin.students.until", { date: date(s.prep_until) })}`,
                    ].filter((x): x is string => !!x);
                    return (
                      <tr key={s.id} className={s.active ? "align-top" : "bg-neutral-50 align-top"}>
                        <td className="px-3 py-3"><BulkCheck id={s.id} label={s.name ?? s.code ?? undefined} /></td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-neutral-900">{s.name ?? "—"}</div>
                          <div className="text-xs text-neutral-500">{[s.code, s.phone ? formatBdPhone(s.phone) : null, s.email].filter(Boolean).join(" · ")}</div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {!s.active && <Badge tone="red">{t("admin.students.off")}</Badge>}
                            {s.blocked_until && <Badge tone="amber">{t("admin.students.blocked", { date: date(s.blocked_until) })}</Badge>}
                            {!s.enrolled && <Badge tone="gray">{t("admin.students.notEnrolled")}</Badge>}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-neutral-700">
                          {s.class_id ? num(s.class_id) : "—"}
                          {s.group_code && <div className="text-xs text-neutral-500">{t(`group.${s.group_code}` as MessageKey)}</div>}
                          {s.version && <div className="text-xs text-neutral-500">{t(`version.${s.version}` as MessageKey)}</div>}
                        </td>
                        <td className="max-w-[180px] px-3 py-3 text-neutral-700">{s.school ?? <span className="text-neutral-400">{t("admin.students.noSchool")}</span>}</td>
                        <td className="px-3 py-3">
                          <div className="flex max-w-[220px] flex-wrap gap-1">
                            {packages.length === 0 ? <Badge tone="gray">{t("admin.students.noPackage")}</Badge> : packages.map((p) => <Badge key={p} tone="green">{p}</Badge>)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-neutral-600">{date(s.joined_at)}</td>
                        <td className="px-3 py-3 text-neutral-600">
                          {num(s.exams)}
                          {s.last_exam_at && <div className="whitespace-nowrap text-xs text-neutral-500">{date(s.last_exam_at)}</div>}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-col items-start gap-1.5">
                            <StudentActive studentId={s.id} active={s.active} />
                            <ClearDevices studentId={s.id} count={s.devices} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pager}
          </div>
        </AdminBulk>
      )}
    </main>
  );
}

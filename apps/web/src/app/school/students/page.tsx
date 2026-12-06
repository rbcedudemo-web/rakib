import { formatBdPhone, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import type { SchoolStudentRow } from "@/lib/school/types";
import { Card } from "@/components/ui";
import { DownloadButtons } from "@/components/reports/StudentReport";

export const metadata = { title: "Students" };

/** Students of the school (they picked this school in their settings) with homework results. */
export default async function SchoolStudents() {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("school_students");
  const rows = (data ?? []) as SchoolStudentRow[];
  const th = "px-3 py-2 font-semibold";
  const td = "px-3 py-2";
  return (
    <main className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{t("school.students.title")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("school.students.note")}</p>
      </div>
      {rows.length > 0 && <DownloadButtons query="?school=1" t={t} />}
      {rows.length === 0 ? (
        <Card className="text-neutral-600">{t("school.students.empty")}</Card>
      ) : (
        <div className="overflow-x-auto rounded-card border border-neutral-200 bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className={th}>{t("report.col.student")}</th>
                <th className={th}>{t("class.label")}</th>
                <th className={th}>{t("school.students.submitted")}</th>
                <th className={th}>{t("school.students.avg")}</th>
                <th className={th}>{t("admin.teachers.phone")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={td}><div className="font-semibold text-neutral-900">{s.name ?? "—"}</div>{s.code && <div className="text-xs text-neutral-500">{s.code}</div>}</td>
                  <td className={td}>{num(s.class_id)}{s.version ? ` · ${t(`version.${s.version}` as MessageKey)}` : ""}</td>
                  <td className={`${td} tabular-nums`}>{num(s.submitted)} / {num(s.given)}</td>
                  <td className={`${td} font-bold tabular-nums`}>{s.avg_percent === null ? "–" : `${num(s.avg_percent)}%`}</td>
                  <td className={td}>{s.phone ? formatBdPhone(s.phone) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

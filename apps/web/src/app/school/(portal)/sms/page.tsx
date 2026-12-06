import { formatBdPhone, toBanglaDigits } from "@rupshi/shared";
import { requireSchoolStaff } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import type { SchoolStudentRow } from "@/lib/school/types";
import { Card } from "@/components/ui";

export const metadata = { title: "Guardian SMS" };

/**
 * School admin: the weekly SMS each guardian would get (last 7 days of homework).
 * Demo only: nothing is sent; a real SMS gateway is a paid service for later.
 */
export default async function SchoolSms() {
  const { profile } = await requireSchoolStaff(true);
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data }, { data: school }] = await Promise.all([
    supabase.rpc("school_students"),
    supabase.from("schools").select("name").eq("id", profile.school_id!).maybeSingle<{ name: string }>(),
  ]);
  const rows = (data ?? []) as SchoolStudentRow[];
  return (
    <main className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{t("school.sms.title")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("school.sms.note")}</p>
      </div>
      <Card className="border border-highlight-200 bg-highlight-50 text-sm text-neutral-800">{t("school.sms.demo")}</Card>
      {rows.length === 0 ? (
        <Card className="text-neutral-600">{t("school.students.empty")}</Card>
      ) : (
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id}>
              <Card className="space-y-1">
                <p className="text-xs font-semibold text-neutral-500">
                  {t("school.sms.to")}: {s.phone ? formatBdPhone(s.phone) : "—"} · {s.name}
                </p>
                <p className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-900">
                  {t("school.sms.text", {
                    school: school?.name ?? "",
                    name: s.name ?? "",
                    given: num(s.given_week),
                    submitted: num(s.submitted_week),
                    avg: s.avg_week === null ? "–" : `${num(s.avg_week)}%`,
                  })}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

import { formatBdPhone, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { AccountActive, AddAccount, SchoolCodeForm, SchoolForm } from "./SchoolForms";

export const metadata = { title: "Schools" };

interface Row {
  id: string; name: string; district: string | null; is_registered: boolean;
  students: number; teachers: number; homework: number; code: string | null;
  year: string | null; sections: number; roster: number; matched: number; pending: number;
  exams: number; att_taken: number; last_change: string | null;
  admins: { id: string; name: string | null; phone: string | null; active: boolean }[];
}

/** RBC admin: schools on the LMS and their school admins. */
export default async function SchoolsPage() {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_schools");
  const rows = (data ?? []) as Row[];
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  return (
    <main className="space-y-5">
      <PageTitle icon="schools" title={t("school.admin.title")} note={t("school.admin.note")} />
      <SchoolForm />
      {rows.length === 0 ? (
        <Card className="text-neutral-600">{t("school.admin.empty")}</Card>
      ) : (
        <AdminBulk kind="schools" ids={rows.map((s) => s.id)}>
        <BulkBar warn="admin.bulk.schoolWarn" />
        <ul className="mt-3 space-y-3">
          {rows.map((s) => (
            <li key={s.id}>
              <Card className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <span className="pt-1"><BulkCheck id={s.id} label={s.name} /></span>
                    <div>
                      <h2 className="text-lg font-bold text-neutral-900">{s.name}</h2>
                      {s.district && <p className="text-sm text-neutral-600">{s.district}</p>}
                    </div>
                  </div>
                  <span className="flex items-center gap-2">
                    {s.is_registered ? <Badge tone="green">{t("school.admin.onLms")}</Badge> : <Badge tone="gray">{t("home.lmsUnregistered")}</Badge>}
                    <SchoolForm initial={s} />
                  </span>
                </div>
                <p className="text-sm text-neutral-700">
                  {t("school.stat.students")}: {num(s.students)} · {t("school.stat.teachers")}: {num(s.teachers)} · {t("school.stat.homework")}: {num(s.homework)}
                </p>
                <p className="text-sm text-neutral-700">
                  {t("school.admin.year")}: {s.year ? num(s.year) : "—"} · {t("school.nav.sections")}: {num(s.sections)} · {t("school.admin.rosterLinked", { n: num(s.matched), total: num(s.roster) })}
                  {s.pending > 0 && <> · <Badge tone="amber">{t("school.admin.joinWaiting", { n: num(s.pending) })}</Badge></>}
                </p>
                {s.is_registered && (
                  <p className="text-sm text-neutral-700">
                    {t("school.admin.use", { exams: num(s.exams ?? 0), taken: num(s.att_taken ?? 0), sections: num(s.sections) })}
                    {s.last_change && <> · {t("school.admin.lastChange", { when: when.format(new Date(s.last_change)) })}</>}
                  </p>
                )}
                <SchoolCodeForm schoolId={s.id} code={s.code} />
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-neutral-800">{t("school.admin.admins")}</h3>
                  {s.admins.length === 0 && <p className="text-sm text-neutral-500">{t("school.admin.noAdmin")}</p>}
                  <ul className="space-y-1">
                    {s.admins.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-neutral-900">{a.name ?? "—"}</span>
                        <span className="text-neutral-600">{a.phone ? formatBdPhone(a.phone) : ""}</span>
                        {!a.active && <Badge tone="gray">{t("school.account.offBadge")}</Badge>}
                        <AccountActive id={a.id} active={a.active} />
                      </li>
                    ))}
                  </ul>
                  <AddAccount schoolId={s.id} label={t("school.admin.addAdmin")} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
        </AdminBulk>
      )}
    </main>
  );
}

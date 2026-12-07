import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { cn } from "@/lib/cn";
import { LeaveDecision, LeaveForm, StaffSheet, type StaffRow } from "./StaffForms";

export const metadata = { title: "Staff" };

interface Leave { id: string; teacher: string | null; starts_on: string; ends_on: string; reason: string; status: "pending" | "approved" | "refused"; days: number; mine: boolean }
const LEAVE: Record<Leave["status"], { k: MessageKey; cls: string }> = {
  pending: { k: "school.staff.pending", cls: "bg-highlight-100 text-[#7a5300]" },
  approved: { k: "school.staff.approved", cls: "bg-primary-50 text-primary-700" },
  refused: { k: "school.staff.refused", cls: "bg-accent-50 text-accent-700" },
};

/** The teachers' own attendance (head teacher marks it) and their leave requests. */
export default async function StaffPage() {
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: day }, { data: leaves }] = await Promise.all([supabase.rpc("school_staff_day"), supabase.rpc("school_leaves_list")]);
  const rows = ((day as { teachers?: StaffRow[] } | null)?.teachers ?? []);
  const list = (leaves ?? []) as Leave[];
  const fmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const date = (s: string) => fmt.format(new Date(`${s}T00:00:00Z`));

  return (
    <main className="space-y-5">
      <PageTitle icon="teachers" title={t("school.nav.staff")} note={t("school.staff.note")} />
      <Panel icon="attendance" title={t("school.staff.today")}><StaffSheet rows={rows} canEdit={admin} /></Panel>
      <Panel icon="calendar" title={t("school.staff.leaveTitle")}>
        <LeaveForm />
        <ul className="mt-4 divide-y divide-neutral-100 border-t border-neutral-100">
          {list.length === 0 && <li className="py-3 text-sm text-neutral-600">{t("school.staff.noLeave")}</li>}
          {list.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 py-3">
              <span className="min-w-0 flex-1">
                <b className="block text-neutral-900">{l.teacher ?? "—"}</b>
                <span className="text-sm text-neutral-600">
                  {date(l.starts_on)}{l.starts_on !== l.ends_on ? ` – ${date(l.ends_on)}` : ""} · {t("school.cal.daysN", { n: num(l.days) })} · {l.reason}
                </span>
              </span>
              <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", LEAVE[l.status].cls)}>{t(LEAVE[l.status].k)}</span>
              {admin && l.status === "pending" && <LeaveDecision leaveId={l.id} />}
            </li>
          ))}
        </ul>
      </Panel>
    </main>
  );
}

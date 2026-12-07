import { ImportBox } from "@/components/school/ImportBox";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { IconChip, Panel, type Hue } from "@/components/shell/Tiles";
import { CalendarForm, DeleteEntry } from "./CalendarForms";
import { BulkBar, BulkCheck, BulkProvider } from "@/components/school/Bulk";

export const metadata = { title: "Calendar" };

interface Entry { id: string; starts_on: string; ends_on: string; title: string; kind: "holiday" | "exam" | "event"; days: number }
const KIND: Record<Entry["kind"], { label: MessageKey; hue: Hue; icon: "calendar" | "exams" | "notice" }> = {
  holiday: { label: "school.cal.holiday", hue: "amber", icon: "calendar" },
  exam: { label: "school.cal.exam", hue: "rose", icon: "exams" },
  event: { label: "school.cal.event", hue: "violet", icon: "notice" },
};

/** The school's year: holidays, exam weeks and events. Holidays colour the routine. */
export default async function CalendarPage() {
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("school_calendar_list");
  const list = (data ?? []) as Entry[];
  const day = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const date = (s: string) => day.format(new Date(`${s}T00:00:00Z`));

  return (
    <main className="space-y-5">
      <PageTitle icon="calendar" title={t("school.nav.calendar")} note={t("school.cal.note")} />
      {admin && <Panel icon="calendar" title={t("school.cal.add")}><CalendarForm /><div className="mt-4 border-t border-neutral-100 pt-4"><ImportBox kind="calendar" /></div></Panel>}
      <Panel icon="today" title={t("school.cal.title")}>
        {list.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("school.cal.none")}</p>
        ) : (
          <BulkProvider kind="calendar" ids={admin ? list.map((e) => e.id) : []}>
          {admin && <div className="mb-2"><BulkBar /></div>}
          <ul className="space-y-2">
            {list.map((e) => {
              const k = KIND[e.kind];
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-neutral-200 p-3">
                  {admin && <BulkCheck id={e.id} label={e.title} />}
                  <IconChip icon={k.icon} hue={k.hue} />
                  <span className="min-w-0 flex-1">
                    <b className="block text-neutral-900">{e.title}</b>
                    <span className="text-sm text-neutral-600">
                      {date(e.starts_on)}{e.starts_on !== e.ends_on ? ` – ${date(e.ends_on)}` : ""} · {t("school.cal.daysN", { n: num(e.days) })}
                    </span>
                  </span>
                  <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">{t(k.label)}</span>
                  {admin && <DeleteEntry entryId={e.id} />}
                </li>
              );
            })}
          </ul>
          </BulkProvider>
        )}
      </Panel>
    </main>
  );
}

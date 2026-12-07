import { ImportBox } from "@/components/school/ImportBox";
import Link from "next/link";
import { toBanglaDigits, dhakaDay, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { cn } from "@/lib/cn";
import { DayRoutine, type DayRow } from "./DayRoutine";
import { RoutineGrid, type Cell, type Period, type Teacher } from "./RoutineGrid";
import { SectionPicker } from "./SectionPicker";
import { PeriodsPanel } from "./PeriodsForm";
import { ClearWeek } from "@/components/school/Bulk";

export const metadata = { title: "Routine" };

type Shift = "morning" | "day";
const isShift = (v: unknown): v is Shift => v === "morning" || v === "day";

interface Week { section: { id: string; class_id: number; name: string; mixed?: boolean; shift?: string | null } | null; periods: Period[];
  all_periods?: (Period & { shift: string | null })[]; cells: Cell[]; teachers: Teacher[]; sections: { id: string; class_id: number; name: string }[] }
interface Month { first: string; days: { date: string; weekday: number; holiday: string | null; periods: number; changes: number }[] }
const DAY_SHORT: MessageKey[] = ["day.sun", "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat"];

/** The class routine: today, the whole week (drag to swap), and the month with holidays. */
export default async function RoutinePage({ searchParams }: { searchParams: Promise<{ section?: string; view?: string; month?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data: setup } = await supabase.rpc("school_setup");
  const sections = ((setup as { sections?: { id: string; class_id: number; name: string; shift?: string | null }[] } | null)?.sections ?? []);
  if (sections.length === 0)
    return (
      <main className="space-y-4">
        <PageTitle icon="routine" title={t("school.nav.routine")} note={t("school.routine.note")} />
        <Card className="text-neutral-700">{t("school.routine.needSections")} <Link href="/school/sections" className="font-semibold text-primary-700 underline">{t("school.nav.sections")}</Link></Card>
      </main>
    );
  const sectionId = sections.find((s) => s.id === sp.section)?.id ?? sections[0].id;
  const view = sp.view === "month" ? "month" : "week";
  const { y, m, d } = dhakaDay();
  const today = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const monthStart = /^\d{4}-\d{2}-\d{2}$/.test(sp.month ?? "") ? sp.month! : `${y}-${String(m).padStart(2, "0")}-01`;

  const [{ data: weekData }, { data: dayData }, { data: monthData }] = await Promise.all([
    supabase.rpc("school_routine_week", { p_section: sectionId }),
    supabase.rpc("school_day_routine", { p_date: today, p_section: sectionId }),
    view === "month" ? supabase.rpc("school_routine_month", { p_section: sectionId, p_month: monthStart }) : Promise.resolve({ data: null }),
  ]);
  const week = (weekData ?? { periods: [], cells: [], teachers: [], sections: [] }) as Week;
  const day = (dayData ?? { rows: [] }) as { rows: DayRow[]; holiday: string | null };
  const shiftsUsed = [...new Set(sections.map((x) => x.shift).filter(isShift))] as Shift[];
  const clashes = week.cells.filter((c) => c.clash).length;
  const tab = (v: string, label: string) => (
    <Link href={`/school/routine?section=${sectionId}&view=${v}`} aria-current={view === v ? "page" : undefined}
      className={cn("flex min-h-10 items-center rounded-[9px] px-4 text-sm font-semibold", view === v ? "bg-primary-600 text-white" : "text-neutral-700 hover:bg-neutral-100")}>{label}</Link>
  );

  return (
    <main className="space-y-5">
      <PageTitle icon="routine" title={t("school.nav.routine")} note={t("school.routine.note")} />

      <div className="flex flex-wrap items-center gap-3">
        <SectionPicker sections={sections} value={sectionId} basePath="/school/routine" extra={`&view=${view}`} />
        <nav className="ml-auto flex gap-1 rounded-[12px] border border-neutral-200 bg-white p-1">
          {tab("week", t("school.routine.week"))}{tab("month", t("school.routine.month"))}
        </nav>
      </div>

      <Panel icon="today" title={t("school.routine.today")} action={day.holiday ? <span className="rounded-full bg-highlight-100 px-3 py-1 text-sm font-semibold text-[#7a5300]">{day.holiday}</span> : undefined}>
        <DayRoutine rows={day.rows} date={today} canEdit showSection={false} />
      </Panel>

      {view === "week" ? (
        <Panel icon="routine" title={t("school.routine.weekTitle")}
          action={clashes > 0 ? <span className="rounded-full bg-accent-50 px-3 py-1 text-sm font-semibold text-accent-700">{t("school.routine.clashN", { n: num(clashes) })}</span> : undefined}>
          <RoutineGrid sectionId={sectionId} periods={week.periods} cells={week.cells} teachers={week.teachers} canEdit={admin} mixed={!!week.section?.mixed} />
          {admin && week.cells.length > 0 && <div className="mt-4 border-t border-neutral-100 pt-3"><ClearWeek sectionId={sectionId} /></div>}
        </Panel>
      ) : (
        <Panel icon="calendar" title={t("school.routine.monthTitle")}>
          <MonthGrid month={(monthData ?? { first: monthStart, days: [] }) as Month} today={today} locale={locale} t={t} />
        </Panel>
      )}

      {admin && <div><ImportBox kind="routine" /></div>}
      {admin && (
        <Panel icon="progress" title={t("school.periods.title")}>
          <PeriodsPanel allPeriods={week.all_periods ?? week.periods} shifts={shiftsUsed} shared={sections.some((x) => !isShift(x.shift))}
            initial={isShift(week.section?.shift) ? week.section!.shift as Shift : null} />
        </Panel>
      )}
    </main>
  );
}

function MonthGrid({ month, today, locale, t }: { month: Month; today: string; locale: string; t: (k: MessageKey, v?: Record<string, string | number>) => string }) {
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const pad = month.days.length ? new Date(month.days[0].date + "T00:00:00Z").getUTCDay() : 0;
  const ym = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const prev = new Date(month.first + "T00:00:00Z"); prev.setUTCMonth(prev.getUTCMonth() - 1);
  const next = new Date(month.first + "T00:00:00Z"); next.setUTCMonth(next.getUTCMonth() + 1);
  const link = (d: Date) => `/school/routine?view=month&month=${d.toISOString().slice(0, 8)}01`;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Link href={link(prev)} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-sm font-semibold">←</Link>
        <b className="text-neutral-900">{ym.format(new Date(month.first + "T00:00:00Z"))}</b>
        <Link href={link(next)} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-sm font-semibold">→</Link>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-neutral-500">
        {DAY_SHORT.map((k) => <div key={k}>{t(k)}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: pad }).map((_, i) => <div key={`p${i}`} />)}
        {month.days.map((d) => {
          const off = !!d.holiday || d.weekday === 5;
          return (
            <div key={d.date} className={cn("min-h-[64px] rounded-[10px] border p-1.5 text-left",
              off ? "border-highlight-400/50 bg-highlight-100/60" : "border-neutral-200 bg-white",
              d.date === today && "ring-2 ring-primary-600")}>
              <div className="text-sm font-bold text-neutral-800">{num(Number(d.date.slice(8)))}</div>
              {d.holiday ? <div className="truncate text-[11px] font-semibold text-[#7a5300]" title={d.holiday}>{d.holiday}</div>
                : d.weekday === 5 ? <div className="text-[11px] text-[#7a5300]">{t("school.routine.weeklyOff")}</div>
                : <div className="text-[11px] text-neutral-500">{t("school.routine.periodsN", { n: num(d.periods) })}</div>}
              {d.changes > 0 && <div className="text-[11px] font-semibold text-accent-700">{t("school.routine.changesN", { n: num(d.changes) })}</div>}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-neutral-500">{t("school.routine.monthNote")}</p>
    </div>
  );
}

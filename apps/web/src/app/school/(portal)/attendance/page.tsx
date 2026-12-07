import Link from "next/link";
import { dhakaDay, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { SectionPicker } from "../routine/SectionPicker";
import { AttendanceSheet, type AttRow } from "./AttendanceSheet";

export const metadata = { title: "Attendance" };

interface Day { date: string; may_take: boolean; holiday: string | null; taken_by: string | null; students: AttRow[] }
interface Today { date: string; holiday: string | null; sections: { section_id: string; class_id: number; section: string; students: number; present: number; marked: number }[] }

/** Daily attendance: the class teacher (or the last period's teacher) marks one section a day. */
export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ section?: string; date?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data: setup } = await supabase.rpc("school_setup");
  const sections = ((setup as { sections?: { id: string; class_id: number; name: string }[] } | null)?.sections ?? []);
  if (sections.length === 0)
    return (
      <main className="space-y-4">
        <PageTitle icon="attendance" title={t("school.nav.attendance")} note={t("school.att.note")} />
        <Card className="text-neutral-700">{t("school.routine.needSections")} <Link href="/school/sections" className="font-semibold text-primary-700 underline">{t("school.nav.sections")}</Link></Card>
      </main>
    );
  const sectionId = sections.find((s) => s.id === sp.section)?.id ?? sections[0].id;
  const { y, m, d } = dhakaDay();
  const today = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const [{ data: dayData }, { data: todayData }] = await Promise.all([
    supabase.rpc("school_attendance_day", { p_section: sectionId, p_date: date }),
    supabase.rpc("school_attendance_today", { p_date: date }),
  ]);
  const day = (dayData ?? { students: [], may_take: false, holiday: null, taken_by: null, date }) as Day;
  const all = (todayData ?? { sections: [] }) as Today;
  const dayFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <main className="space-y-5">
      <PageTitle icon="attendance" title={t("school.nav.attendance")} note={t("school.att.note")} />
      <div className="flex flex-wrap items-center gap-3">
        <SectionPicker sections={sections} value={sectionId} basePath="/school/attendance" extra={date === today ? "" : `&date=${date}`} />
        <form className="flex items-center gap-2 text-sm text-neutral-700">
          <input type="hidden" name="section" value={sectionId} />
          <label htmlFor="date">{t("school.att.day")}</label>
          <input id="date" type="date" name="date" defaultValue={date} max={today} className="h-11 rounded-[10px] border border-neutral-300 bg-white px-3 text-base" />
          <button type="submit" className="min-h-11 rounded-[10px] bg-primary-600 px-4 text-sm font-semibold text-white">{t("school.routine.show")}</button>
        </form>
      </div>

      <Panel icon="attendance" title={`${dayFmt.format(new Date(date + "T00:00:00Z"))}`}
        action={day.holiday ? <span className="rounded-full bg-highlight-100 px-3 py-1 text-sm font-semibold text-[#7a5300]">{day.holiday}</span>
          : day.taken_by ? <Badge tone="green">{t("school.att.takenBy", { name: day.taken_by })}</Badge> : <Badge tone="amber">{t("school.att.notTaken")}</Badge>}>
        {!day.may_take && <p className="mb-3 rounded-[10px] bg-neutral-50 p-3 text-sm text-neutral-700">{t("school.att.whoCan")}</p>}
        <AttendanceSheet sectionId={sectionId} date={date} students={day.students} mayTake={day.may_take} />
      </Panel>

      <Panel icon="progress" title={t("school.att.allSections")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead className="text-xs text-neutral-500"><tr>
              <th className="py-2 pr-3 font-semibold">{t("school.section")}</th>
              <th className="py-2 pr-3 font-semibold">{t("school.att.present")}</th>
              <th className="py-2 pr-3 font-semibold">{t("school.stat.students")}</th>
              <th className="py-2 font-semibold">{t("school.att.state")}</th>
            </tr></thead>
            <tbody>
              {all.sections.map((s) => (
                <tr key={s.section_id} className="border-t border-neutral-100">
                  <td className="py-2 pr-3"><Link href={`/school/attendance?section=${s.section_id}&date=${date}`} className="font-semibold text-neutral-900 hover:text-primary-700">{t("class.label")} {num(s.class_id)} {s.section}</Link></td>
                  <td className="py-2 pr-3 tabular-nums">{num(s.present)}</td>
                  <td className="py-2 pr-3 tabular-nums">{num(s.students)}</td>
                  <td className="py-2">{s.marked > 0 ? <Badge tone="green">{t("school.att.done")}</Badge> : <Badge tone="gray">{t("school.att.notTaken")}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </main>
  );
}

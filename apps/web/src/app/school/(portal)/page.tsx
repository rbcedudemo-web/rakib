import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/supabase/server";
import type { HomeworkRow } from "@/lib/school/types";
import { Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { ActionTile, Panel, StatTile } from "@/components/shell/Tiles";
import { HomeworkList } from "./HomeworkList";
import { DayRoutine, type DayRow } from "./routine/DayRoutine";

export const metadata = { title: "My School" };

interface Overview { students: number; homework: number; submissions: number; to_mark: number; teachers: unknown[] }

/** School dashboard: today's numbers first, then what needs doing, then the latest homework. */
export default async function SchoolHome() {
  const { t, locale } = await getT();
  const session = await getSession();
  const admin = session?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: ov }, { data: hw }, { data: att }, { data: day }] = await Promise.all([
    supabase.rpc("school_overview"), supabase.rpc("school_homework"),
    supabase.rpc("school_attendance_today"), supabase.rpc("school_day_routine"),
  ]);
  const today = (att ?? { sections: [] }) as { date: string; holiday: string | null; sections: { section_id: string; class_id: number; section: string; students: number; present: number; marked: number }[] };
  const present = today.sections.reduce((a, s) => a + s.present, 0);
  const onRoll = today.sections.reduce((a, s) => a + s.students, 0);
  const notTaken = today.sections.filter((s) => s.marked === 0).length;
  const dayRoutine = (day ?? { rows: [] }) as { date: string; holiday: string | null; rows: DayRow[] };
  const o = (ov ?? {}) as Overview;
  const rows = (hw ?? []) as HomeworkRow[];
  const open = rows.filter((h) => new Date(h.due_at).getTime() > Date.now());

  return (
    <main className="space-y-5">
      <PageTitle icon="dashboard" title={t("school.nav.dashboard")} note={t(admin ? "school.dash.noteAdmin" : "school.dash.noteTeacher")} />
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile icon="students" hue="green" value={num(o.students ?? 0)} label={t("school.stat.students")} href="/school/students" more={t("admin.dash.open")} />
        <StatTile icon="teachers" hue="violet" value={num((o.teachers ?? []).length)} label={t("school.stat.teachers")} href={admin ? "/school/teachers" : undefined} more={admin ? t("admin.dash.open") : undefined} />
        <StatTile icon="homework" hue="blue" value={num(open.length)} label={t("school.dash.openHw")} href="/school/homework" more={t("school.dash.allHw", { n: num(o.homework ?? 0) })} />
        <StatTile icon="marking" hue="amber" value={num(o.to_mark ?? 0)} label={t("school.stat.toMark")} href="/school/homework" more={t("admin.dash.open")} />
        <StatTile icon="attendance" hue="rose" value={onRoll ? `${num(present)} / ${num(onRoll)}` : "–"} label={t("school.dash.presentToday")} href="/school/attendance"
          more={notTaken > 0 ? t("school.dash.attNotTaken", { n: num(notTaken) }) : t("school.dash.attDone")} pct={onRoll ? Math.round((present / onRoll) * 100) : 0} />
      </section>

      <Panel icon="today" title={t("school.routine.today")}
        action={<Link href="/school/routine" className="text-sm font-semibold text-primary-700">{t("admin.dash.all")} →</Link>}>
        {dayRoutine.holiday
          ? <p className="rounded-[10px] bg-highlight-100 p-3 text-sm font-semibold text-[#7a5300]">{dayRoutine.holiday}</p>
          : <DayRoutine rows={dayRoutine.rows.slice(0, 8)} date={dayRoutine.date} canEdit={false} />}
      </Panel>

      <Panel icon="checklist" title={t("school.dash.quick")}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <ActionTile icon="homework" hue="blue" href="/school/homework" title={t("school.dash.giveHw")} note={t("school.dash.giveHwNote")} />
          <ActionTile icon="bank" hue="green" href="/school/questions" title={t("school.nav.bank")} note={t("school.dash.bankNote")} />
          <ActionTile icon="attendance" hue="rose" href="/school/attendance" title={t("school.nav.attendance")} note={t("school.dash.attNote")} />
          <ActionTile icon="ai" hue="amber" href="/school/ai" title={t("school.nav.ai")} note={t("school.dash.aiNote")} />
        </div>
      </Panel>

      <Panel icon="homework" title={t("school.dash.latest")} action={<Link href="/school/homework" className="text-sm font-semibold text-primary-700">{t("admin.dash.all")} →</Link>}>
        {rows.length === 0 ? <Card className="text-neutral-600">{t("school.hw.empty")}</Card> : <HomeworkList rows={rows.slice(0, 5)} locale={locale} t={t} />}
      </Panel>
    </main>
  );
}

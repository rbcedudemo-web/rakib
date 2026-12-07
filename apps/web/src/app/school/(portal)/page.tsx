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

export const metadata = { title: "My School" };

interface Overview { students: number; homework: number; submissions: number; to_mark: number; teachers: unknown[] }

/** School dashboard: today's numbers first, then what needs doing, then the latest homework. */
export default async function SchoolHome() {
  const { t, locale } = await getT();
  const session = await getSession();
  const admin = session?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: ov }, { data: hw }] = await Promise.all([supabase.rpc("school_overview"), supabase.rpc("school_homework")]);
  const o = (ov ?? {}) as Overview;
  const rows = (hw ?? []) as HomeworkRow[];
  const open = rows.filter((h) => new Date(h.due_at).getTime() > Date.now());
  const given = rows.reduce((a, h) => a + h.students, 0);
  const submitted = rows.reduce((a, h) => a + h.submitted, 0);
  const rate = given ? Math.round((submitted / given) * 100) : 0;

  return (
    <main className="space-y-5">
      <PageTitle icon="dashboard" title={t("school.nav.dashboard")} note={t(admin ? "school.dash.noteAdmin" : "school.dash.noteTeacher")} />
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile icon="students" hue="green" value={num(o.students ?? 0)} label={t("school.stat.students")} href="/school/students" more={t("admin.dash.open")} />
        <StatTile icon="teachers" hue="violet" value={num((o.teachers ?? []).length)} label={t("school.stat.teachers")} href={admin ? "/school/teachers" : undefined} more={admin ? t("admin.dash.open") : undefined} />
        <StatTile icon="homework" hue="blue" value={num(open.length)} label={t("school.dash.openHw")} href="/school/homework" more={t("school.dash.allHw", { n: num(o.homework ?? 0) })} />
        <StatTile icon="marking" hue="amber" value={num(o.to_mark ?? 0)} label={t("school.stat.toMark")} href="/school/homework" more={t("admin.dash.open")} />
        <StatTile icon="progress" hue="rose" value={`${num(rate)}%`} label={t("school.dash.submitRate")} pct={rate} />
      </section>

      <Panel icon="checklist" title={t("school.dash.quick")}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <ActionTile icon="homework" hue="blue" href="/school/homework" title={t("school.dash.giveHw")} note={t("school.dash.giveHwNote")} />
          <ActionTile icon="bank" hue="green" href="/school/questions" title={t("school.nav.bank")} note={t("school.dash.bankNote")} />
          <ActionTile icon="students" hue="violet" href="/school/students" title={t("school.nav.students")} note={t("school.dash.studentsNote")} />
          <ActionTile icon="ai" hue="amber" href="/school/ai" title={t("school.nav.ai")} note={t("school.dash.aiNote")} />
        </div>
      </Panel>

      <Panel icon="homework" title={t("school.dash.latest")} action={<Link href="/school/homework" className="text-sm font-semibold text-primary-700">{t("admin.dash.all")} →</Link>}>
        {rows.length === 0 ? <Card className="text-neutral-600">{t("school.hw.empty")}</Card> : <HomeworkList rows={rows.slice(0, 5)} locale={locale} t={t} />}
      </Panel>
    </main>
  );
}

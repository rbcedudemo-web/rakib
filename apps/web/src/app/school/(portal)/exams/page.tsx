import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { IconChip, Panel } from "@/components/shell/Tiles";
import { ExamForm, GradeTable } from "./ExamForms";

export const metadata = { title: "Exams" };

interface ExamRow {
  id: string; name: string; starts_on: string; ends_on: string; published: boolean;
  papers: number; sections: number; marked: number; expected: number;
}
interface Grade { letter: string; min_percent: number; point: number }
/** What a school starts with if it has not written its own table yet. */
const DEFAULT_GRADES: Grade[] = [
  { letter: "A+", min_percent: 80, point: 5 }, { letter: "A", min_percent: 70, point: 4 },
  { letter: "A-", min_percent: 60, point: 3.5 }, { letter: "B", min_percent: 50, point: 3 },
  { letter: "C", min_percent: 40, point: 2 }, { letter: "D", min_percent: 33, point: 1 },
  { letter: "F", min_percent: 0, point: 0 },
];

/** Every exam of the running year: make one, see how far the marking is, publish the result. */
export default async function ExamsPage() {
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: list }, { data: gradeData }] = await Promise.all([
    supabase.rpc("school_exams_list"),
    supabase.rpc("school_grade_table"),
  ]);
  const exams = ((list ?? []) as ExamRow[]);
  const grades = (gradeData ?? []) as Grade[];
  const day = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const date = (s: string) => day.format(new Date(`${s}T00:00:00Z`));

  return (
    <main className="space-y-5">
      <PageTitle icon="exams" title={t("school.nav.exams")} note={t("school.exam.note")} />

      {admin && <Panel icon="exams" title={t("school.exam.new")}><ExamForm /></Panel>}

      <Panel icon="results" title={t("school.exam.title")}>
        {exams.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("school.exam.none")}</p>
        ) : (
          <ul className="space-y-2">
            {exams.map((e) => {
              const pct = e.expected > 0 ? Math.round((100 * e.marked) / e.expected) : 0;
              return (
                <li key={e.id}>
                  <Link href={`/school/exams/${e.id}`} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-neutral-200 bg-white p-3 transition-colors hover:border-primary-600">
                    <IconChip icon="exams" hue={e.published ? "green" : "amber"} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <b className="text-neutral-900">{e.name}</b>
                        {e.published
                          ? <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">{t("school.exam.published")}</span>
                          : <span className="rounded-full bg-highlight-100 px-2.5 py-0.5 text-xs font-semibold text-[#7a5300]">{t("school.exam.unpublished")}</span>}
                      </span>
                      <span className="mt-0.5 block text-sm text-neutral-600">
                        {date(e.starts_on)} – {date(e.ends_on)} · {t("school.exam.papersN", { n: num(e.papers) })} · {t("school.exam.sectionsN", { n: num(e.sections) })}
                      </span>
                      <span className="mt-1 block text-[13px] text-neutral-500">{t("school.exam.markedN", { done: num(e.marked), all: num(e.expected) })}</span>
                      <span className="mt-1 block h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-neutral-100">
                        <span className="block h-full rounded-full bg-primary-600" style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                    <span className="text-[13px] font-semibold text-primary-700">{t("school.exam.open")} →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {admin ? (
        <Panel icon="progress" title={t("school.grade.title")}>
          <GradeTable grades={grades.length ? grades : DEFAULT_GRADES} />
        </Panel>
      ) : (
        <Card>
          <h2 className="mb-2 text-lg font-bold text-neutral-900">{t("school.grade.title")}</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {(grades.length ? grades : DEFAULT_GRADES).map((g) => (
              <li key={g.letter} className="rounded-full bg-neutral-100 px-3 py-1 font-semibold text-neutral-700">
                {g.letter} · {num(g.min_percent)}% · {num(g.point)}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}

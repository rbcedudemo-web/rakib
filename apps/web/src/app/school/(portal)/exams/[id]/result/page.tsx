import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { cn } from "@/lib/cn";

export const metadata = { title: "Result" };

interface Subject { subject: string; marks: number | null; full: number; absent: boolean; pass: boolean; grade: { letter: string; point: number } | null }
interface ResultRow {
  roster_id: string; roll: number; name: string; subjects: Subject[];
  got: number; full: number; marked: number; percent: number | null; failed: boolean; gpa: number | null; grade: string | null; place: number;
}
interface Result { exam: { id: string; name: string; published: boolean } | null; section: { id: string; class_id: number; name: string } | null; rows: ResultRow[] }

/** One result card per student, laid out for the printer (one page each). */
export default async function ResultPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }>;
}) {
  const { id } = await params;
  const { section } = await searchParams;
  if (!isUuid(id) || !section || !isUuid(section)) notFound();
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("school_exam_result", { p_exam: id, p_section: section });
  const result = (data ?? null) as Result | null;
  if (!result?.exam) notFound();
  const schoolId = (await getSession())?.profile.school_id;
  const { data: row } = schoolId
    ? await supabase.from("schools").select("name").eq("id", schoolId).maybeSingle<{ name: string }>()
    : { data: null };
  const name = row?.name ?? "";
  const sec = result.section;

  return (
    <main className="space-y-5">
      <div className="print:hidden">
        <PageTitle icon="print" title={t("school.exam.printResult")}
          note={`${result.exam.name}${sec ? ` · ${t("class.label")} ${num(sec.class_id)} · ${sec.name}` : ""}`}
          action={<Link href={`/school/exams/${id}?section=${section}`} className="text-sm font-semibold text-primary-700 underline">← {t("school.exam.result")}</Link>} />
      </div>

      <div className="space-y-5">
        {result.rows.map((r) => (
          <section key={r.roster_id} className="break-inside-avoid rounded-[14px] border border-neutral-200 bg-white p-5 print:break-after-page print:border-0">
            <header className="mb-3 border-b border-neutral-200 pb-3 text-center">
              {name && <h1 className="text-lg font-bold text-neutral-900">{name}</h1>}
              <p className="text-sm text-neutral-600">{result.exam!.name}{sec ? ` · ${t("class.label")} ${num(sec.class_id)} · ${sec.name}` : ""}</p>
            </header>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <b className="text-neutral-900">{r.name}</b>
              <span className="text-sm text-neutral-600">{t("school.exam.roll")}: {num(r.roll)}</span>
              <span className="ml-auto text-sm text-neutral-600">{t("school.exam.place")}: {r.failed ? t("school.exam.failed") : num(r.place)}</span>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold text-neutral-500">
                  <th className="py-1.5">{t("school.exam.subject")}</th>
                  <th className="py-1.5 text-right">{t("school.exam.fullMarks")}</th>
                  <th className="py-1.5 text-right">{t("school.exam.total")}</th>
                  <th className="py-1.5 text-right">{t("school.exam.grade")}</th>
                </tr>
              </thead>
              <tbody>
                {r.subjects.map((s) => (
                  <tr key={s.subject} className="border-t border-neutral-100">
                    <td className="py-1.5 font-semibold text-neutral-900">{s.subject}</td>
                    <td className="py-1.5 text-right tabular-nums text-neutral-700">{num(s.full)}</td>
                    <td className={cn("py-1.5 text-right tabular-nums", s.pass ? "text-neutral-700" : "font-semibold text-accent-700")}>
                      {s.absent ? t("school.exam.absent") : s.marks === null ? "—" : num(s.marks)}
                    </td>
                    <td className="py-1.5 text-right font-semibold text-neutral-900">{s.grade?.letter ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-neutral-300 font-semibold text-neutral-900">
                  <td className="py-2">{t("school.exam.total")}</td>
                  <td className="py-2 text-right tabular-nums">{num(r.full)}</td>
                  <td className="py-2 text-right tabular-nums">{num(r.got)}</td>
                  <td className="py-2 text-right">{r.grade ?? "—"}</td>
                </tr>
              </tfoot>
            </table>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-neutral-100 px-3 py-1 font-semibold text-neutral-700">{t("school.exam.percent")}: {r.percent === null ? "—" : `${num(r.percent)}%`}</span>
              <span className="rounded-full bg-primary-50 px-3 py-1 font-semibold text-primary-700">{t("school.exam.gpa")}: {r.gpa === null ? "—" : num(Number(r.gpa).toFixed(2))}</span>
              {r.failed && <span className="rounded-full bg-accent-50 px-3 py-1 font-semibold text-accent-700">{t("school.exam.failed")}</span>}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}

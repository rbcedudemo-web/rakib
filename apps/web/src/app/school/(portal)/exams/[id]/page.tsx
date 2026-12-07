import { ImportBox } from "@/components/school/ImportBox";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { cn } from "@/lib/cn";
import { SectionPicker } from "../../routine/SectionPicker";
import { ExamActions, ExamForm } from "../ExamForms";
import { DeletePaper, PaperForm } from "./PaperForms";
import { BulkBar, BulkCheck, BulkProvider } from "@/components/school/Bulk";

export const metadata = { title: "Exam" };

interface Paper {
  id: string; section_id: string; class_id: number; section: string; subject: string;
  full_marks: number; pass_marks: number; on_date: string | null; starts_at: string | null; room: string | null;
  students: number; marked: number; group_code?: "science" | "commerce" | "arts" | null;
}
interface Subject { subject: string; marks: number | null; full: number; absent: boolean; pass: boolean; grade: { letter: string; point: number } | null }
interface ResultRow {
  roster_id: string; roll: number; name: string; subjects: Subject[];
  got: number; full: number; marked: number; percent: number | null; failed: boolean; gpa: number | null; grade: string | null; place: number;
}
interface Result { exam: { id: string; name: string; published: boolean } | null; section: { id: string; class_id: number; name: string } | null; rows: ResultRow[] }

/** One exam: its routine per section, the mark sheets, and the result with GPA. */
export default async function ExamPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: list }, { data: setup }] = await Promise.all([
    supabase.rpc("school_exams_list"),
    supabase.rpc("school_setup"),
  ]);
  const exam = ((list ?? []) as { id: string; name: string; starts_on: string; ends_on: string; published: boolean }[]).find((e) => e.id === id);
  if (!exam) notFound();
  const sections = ((setup as { sections?: { id: string; class_id: number; name: string; group_code: string | null }[] } | null)?.sections ?? []);
  const sectionId = sections.find((s) => s.id === sp.section)?.id ?? sections[0]?.id;
  const current = sections.find((s) => s.id === sectionId);
  const mixed = !!current && current.class_id >= 9 && !current.group_code;

  const [{ data: paperData }, { data: resultData }] = await Promise.all([
    supabase.rpc("school_exam_papers_list", { p_exam: id, p_section: sectionId ?? null }),
    sectionId ? supabase.rpc("school_exam_result", { p_exam: id, p_section: sectionId }) : Promise.resolve({ data: null }),
  ]);
  const papers = ((paperData ?? []) as Paper[]);
  const result = (resultData ?? { exam: null, section: null, rows: [] }) as Result;
  const day = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const date = (s: string | null) => (s ? day.format(new Date(`${s}T00:00:00Z`)) : "—");
  const hhmm = (s: string | null) => (s ? num(s.slice(0, 5)) : "—");
  const marksIn = result.rows.some((r) => r.marked > 0);

  return (
    <main className="space-y-5">
      <PageTitle icon="exams" title={exam.name} note={t("school.exam.note")}
        action={<Link href="/school/exams" className="text-sm font-semibold text-primary-700 underline">← {t("school.exam.back")}</Link>} />

      {admin && (
        <Panel icon="exams" title={t("school.save")} action={<ExamActions examId={exam.id} published={exam.published} />}>
          <ExamForm exam={exam} />
          <p className="mt-3 text-sm text-neutral-600">{t("school.exam.publishNote")}</p>
        </Panel>
      )}

      {sections.length === 0 ? (
        <Panel icon="sections" title={t("school.nav.sections")}>
          <p className="text-sm text-neutral-600">{t("school.routine.needSections")}{" "}
            <Link href="/school/sections" className="font-semibold text-primary-700 underline">{t("school.nav.sections")}</Link></p>
        </Panel>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SectionPicker sections={sections} value={sectionId!} basePath={`/school/exams/${id}`} />
          </div>

          <Panel icon="routine" title={t("school.exam.papers")}>
            {papers.length === 0 ? (
              <p className="text-sm text-neutral-600">{t("school.exam.noPapers")}</p>
            ) : (
              <BulkProvider kind="paper" ids={admin ? papers.map((p) => p.id) : []}>
              {admin && <div className="mb-2"><BulkBar /></div>}
              <div className="-mx-1 overflow-x-auto px-1">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold text-neutral-500">
                      {admin && <th className="w-8 py-2" />}
                      <th className="py-2">{t("school.exam.subject")}</th>
                      <th className="py-2">{t("school.exam.onDate")}</th>
                      <th className="py-2">{t("school.exam.startsAt")}</th>
                      <th className="py-2">{t("school.exam.room")}</th>
                      <th className="py-2">{t("school.exam.fullMarks")}</th>
                      <th className="py-2">{t("school.exam.marks")}</th>
                      {admin && <th className="py-2" />}
                    </tr>
                  </thead>
                  <tbody>
                    {papers.map((p) => (
                      <tr key={p.id} className="border-t border-neutral-100">
                        {admin && <td className="py-2"><BulkCheck id={p.id} label={p.subject} /></td>}
                        <td className="py-2 font-semibold text-neutral-900">{p.subject}{p.group_code && <span className="ml-1.5 rounded bg-[#f1ebff] px-1.5 py-0.5 text-xs font-bold text-[#6d3fc0]">{t(`group.${p.group_code}`)}</span>}</td>
                        <td className="py-2 text-neutral-700">{date(p.on_date)}</td>
                        <td className="py-2 text-neutral-700">{hhmm(p.starts_at)}</td>
                        <td className="py-2 text-neutral-700">{p.room ?? "—"}</td>
                        <td className="py-2 tabular-nums text-neutral-700">{num(p.full_marks)} / {num(p.pass_marks)}</td>
                        <td className="py-2">
                          <Link href={`/school/exams/${id}/marks?paper=${p.id}`} className="font-semibold text-primary-700 underline">
                            {num(p.marked)}/{num(p.students)} · {t("school.exam.marks")}
                          </Link>
                        </td>
                        {admin && <td className="py-2 text-right"><DeletePaper paperId={p.id} /></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </BulkProvider>
            )}
            {admin && <div className="mt-4 space-y-3 border-t border-neutral-100 pt-4"><PaperForm examId={id} sectionId={sectionId!} mixed={mixed} /><ImportBox kind="papers" examId={id} /></div>}
          </Panel>

          <Panel icon="results" title={t("school.exam.result")}
            action={marksIn ? <Link href={`/school/exams/${id}/result?section=${sectionId}`} className="text-sm font-semibold text-primary-700 underline">{t("school.exam.printResult")}</Link> : undefined}>
            {sectionId && papers.length > 0 && <div className="mb-4"><ImportBox kind="marks" examId={id} sectionId={sectionId} /></div>}
            {!marksIn ? (
              <p className="text-sm text-neutral-600">{t("school.exam.noResult")}</p>
            ) : (
              <>
                <div className="-mx-1 overflow-x-auto px-1">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold text-neutral-500">
                        <th className="py-2">{t("school.exam.roll")}</th>
                        <th className="py-2">{t("school.exam.student")}</th>
                        <th className="py-2">{t("school.exam.total")}</th>
                        <th className="py-2">{t("school.exam.percent")}</th>
                        <th className="py-2">{t("school.exam.gpa")}</th>
                        <th className="py-2">{t("school.exam.grade")}</th>
                        <th className="py-2">{t("school.exam.place")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.rows.map((r) => (
                        <tr key={r.roster_id} className={cn("border-t border-neutral-100", r.failed && "bg-accent-50/50")}>
                          <td className="py-2 tabular-nums text-neutral-700">{num(r.roll)}</td>
                          <td className="py-2 font-semibold text-neutral-900">{r.name}</td>
                          <td className="py-2 tabular-nums text-neutral-700">{num(r.got)} / {num(r.full)}</td>
                          <td className="py-2 tabular-nums text-neutral-700">{r.percent === null ? "—" : `${num(r.percent)}%`}</td>
                          <td className="py-2 tabular-nums font-semibold text-neutral-900">{r.gpa === null ? "—" : num(Number(r.gpa).toFixed(2))}</td>
                          <td className="py-2"><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold",
                            r.failed ? "bg-accent-50 text-accent-700" : "bg-primary-50 text-primary-700")}>{r.grade ?? "—"}</span></td>
                          <td className="py-2 tabular-nums text-neutral-700">{r.failed ? t("school.exam.failed") : num(r.place)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs text-neutral-500">{t("school.exam.resultNote")}</p>
              </>
            )}
          </Panel>
        </>
      )}
    </main>
  );
}

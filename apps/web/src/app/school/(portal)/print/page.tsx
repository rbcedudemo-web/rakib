import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { cn } from "@/lib/cn";
import { SectionPicker } from "../routine/SectionPicker";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "Print" };

interface Student { id: string; class_id: number; section: string; roll: number; name: string; school_code: string }
interface Paper { subject: string; on_date: string | null; starts_at: string | null; room: string | null }
type Kind = "id" | "admit" | "seats";

/** ID cards, admit cards and the seat plan of one section, laid out for paper. */
export default async function PrintPage({ searchParams }: { searchParams: Promise<{ section?: string; kind?: string; exam?: string; per?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const schoolId = (await getSession())?.profile.school_id;
  const [{ data: setup }, { data: exams }, { data: school }] = await Promise.all([
    supabase.rpc("school_setup"), supabase.rpc("school_exams_list"),
    schoolId ? supabase.from("schools").select("name").eq("id", schoolId).maybeSingle<{ name: string }>() : Promise.resolve({ data: null }),
  ]);
  const s = (setup ?? {}) as { sections?: { id: string; class_id: number; name: string }[]; year?: { name: string } | null };
  const sections = s.sections ?? [];
  const kind: Kind = sp.kind === "admit" || sp.kind === "seats" ? sp.kind : "id";
  const examList = ((exams ?? []) as { id: string; name: string }[]);
  const examId = examList.find((e) => e.id === sp.exam)?.id ?? examList[0]?.id;
  const exam = examList.find((e) => e.id === examId);
  const per = Math.min(60, Math.max(5, Number(sp.per) || 30));
  const sectionId = sections.find((x) => x.id === sp.section)?.id ?? sections[0]?.id;
  const [{ data: roster }, { data: papers }] = await Promise.all([
    sectionId ? supabase.rpc("school_roster_list", { p_section: sectionId }) : Promise.resolve({ data: [] }),
    sectionId && examId && kind === "admit" ? supabase.rpc("school_exam_papers_list", { p_exam: examId, p_section: sectionId }) : Promise.resolve({ data: [] }),
  ]);
  const students = (roster ?? []) as Student[];
  const routine = ((papers ?? []) as Paper[]);
  const schoolName = school?.name ?? "";
  const yearName = s.year?.name ?? "";
  const q = (k: Kind) => `/school/print?kind=${k}${sectionId ? `&section=${sectionId}` : ""}${examId ? `&exam=${examId}` : ""}`;
  const fmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const date = (d: string | null) => (d ? fmt.format(new Date(`${d}T00:00:00Z`)) : "—");
  const tab = (k: Kind, label: string) => (
    <Link href={q(k)} aria-current={kind === k ? "page" : undefined}
      className={cn("flex min-h-10 items-center rounded-[9px] px-4 text-sm font-semibold", kind === k ? "bg-primary-600 text-white" : "text-neutral-700 hover:bg-neutral-100")}>{label}</Link>
  );
  const rooms: Student[][] = [];
  for (let i = 0; i < students.length; i += per) rooms.push(students.slice(i, i + per));

  return (
    <main className="space-y-5">
      <div className="space-y-4 print:hidden">
        <PageTitle icon="print" title={t("school.nav.print")} note={t("school.print.note")} />
        <nav className="flex w-fit flex-wrap gap-1 rounded-[12px] border border-neutral-200 bg-white p-1">
          {tab("id", t("school.print.idCards"))}{tab("admit", t("school.print.admit"))}{tab("seats", t("school.print.seats"))}
        </nav>
        <div className="flex flex-wrap items-end gap-3">
          {sectionId && <SectionPicker sections={sections} value={sectionId} basePath="/school/print" extra={`&kind=${kind}${examId ? `&exam=${examId}` : ""}&per=${per}`} />}
          {kind !== "id" && examList.length > 0 && (
            <form className="flex flex-wrap items-end gap-2" action="/school/print">
              <input type="hidden" name="kind" value={kind} />
              {sectionId && <input type="hidden" name="section" value={sectionId} />}
              <label className="text-sm text-neutral-700">{t("school.print.exam")}
                <select name="exam" defaultValue={examId} className="ml-2 h-11 rounded-[10px] border border-neutral-300 bg-white px-3 text-base">
                  {examList.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
              {kind === "seats" && (
                <label className="text-sm text-neutral-700">{t("school.print.perRoom")}
                  <input name="per" type="number" min={5} max={60} defaultValue={per} className="ml-2 h-11 w-20 rounded-[10px] border border-neutral-300 bg-white px-2 text-base" />
                </label>
              )}
              <button className="h-11 rounded-[10px] bg-neutral-100 px-4 text-sm font-semibold">✓</button>
            </form>
          )}
          <span className="ml-auto"><PrintButton /></span>
        </div>
        {kind !== "id" && examList.length === 0 && <Panel title={t("school.print.exam")}><p className="text-sm text-neutral-600">{t("school.print.pickExam")}</p></Panel>}
      </div>

      {students.length === 0 ? <p className="text-sm text-neutral-600">{t("school.print.none")}</p>
        : kind === "id" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-3">
            {students.map((st) => (
              <div key={st.id} className="break-inside-avoid overflow-hidden rounded-[12px] border-2 border-primary-700 bg-white">
                <div className="bg-primary-700 px-3 py-2 text-center text-sm font-bold text-white print:bg-primary-700">{schoolName}</div>
                <div className="flex gap-3 p-3">
                  <div className="flex h-24 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-400 text-xs text-neutral-500">{t("school.print.photo")}</div>
                  <div className="min-w-0 space-y-0.5 text-sm">
                    <b className="block text-base text-neutral-900">{st.name}</b>
                    <div>{t("class.label")}: {num(st.class_id)} · {t("school.section")}: {st.section}</div>
                    <div>{t("school.exam.roll")}: {num(st.roll)}</div>
                    <div>{t("school.print.code")}: <b className="font-mono">{st.school_code}</b></div>
                    <div className="text-neutral-500">{t("school.print.year")}: {num(yearName)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : kind === "admit" ? (
          <div className="space-y-4">
            {students.map((st) => (
              <section key={st.id} className="break-inside-avoid rounded-[12px] border border-neutral-300 bg-white p-4 print:break-after-page">
                <header className="border-b border-neutral-200 pb-2 text-center">
                  <h2 className="text-lg font-bold text-neutral-900">{schoolName}</h2>
                  <p className="text-sm font-semibold text-neutral-700">{t("school.print.admit")} · {exam?.name ?? ""}</p>
                </header>
                <div className="mt-3 flex gap-4">
                  <div className="flex h-24 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-400 text-xs text-neutral-500">{t("school.print.photo")}</div>
                  <div className="space-y-0.5 text-sm">
                    <b className="block text-base text-neutral-900">{st.name}</b>
                    <div>{t("class.label")}: {num(st.class_id)} · {t("school.section")}: {st.section} · {t("school.exam.roll")}: {num(st.roll)}</div>
                    <div>{t("school.print.code")}: <b className="font-mono">{st.school_code}</b></div>
                  </div>
                </div>
                {routine.length > 0 && (
                  <table className="mt-3 w-full text-sm">
                    <tbody>
                      {routine.map((p) => (
                        <tr key={p.subject} className="border-t border-neutral-100">
                          <td className="py-1 font-semibold">{p.subject}</td>
                          <td className="py-1 text-right">{date(p.on_date)} · {p.starts_at ? num(p.starts_at.slice(0, 5)) : "—"}{p.room ? ` · ${p.room}` : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-8 text-right text-xs text-neutral-600"><span className="inline-block border-t border-neutral-500 px-6 pt-1">{t("school.print.headSign")}</span></p>
              </section>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {rooms.map((room, i) => (
              <section key={i} className="break-inside-avoid rounded-[12px] border border-neutral-300 bg-white p-4 print:break-after-page">
                <h2 className="mb-3 text-center text-lg font-bold text-neutral-900">{exam?.name ?? ""} · {t("school.print.roomN", { n: num(i + 1) })}</h2>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 print:grid-cols-5">
                  {room.map((st) => (
                    <div key={st.id} className="rounded-lg border border-neutral-300 p-2 text-center text-xs">
                      <b className="block text-base text-neutral-900">{num(st.roll)}</b>
                      <span className="block truncate">{st.name}</span>
                      <span className="text-neutral-500">{num(st.class_id)} · {st.section}</span>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
    </main>
  );
}

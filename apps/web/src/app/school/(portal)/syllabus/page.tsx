import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { SectionPicker } from "../routine/SectionPicker";
import { ChapterTick, DeleteChapter, SyllabusForm } from "./SyllabusForms";

export const metadata = { title: "Syllabus" };

interface Chapter { id: string; chapter: string; planned_on: string | null; done_on: string | null; teacher: string | null; note: string | null }
interface SubjectRow { subject: string; done: number; total: number; chapters: Chapter[] }

/** How far each subject of a section has gone, chapter by chapter. */
export default async function SyllabusPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data: setup } = await supabase.rpc("school_setup");
  const sections = ((setup as { sections?: { id: string; class_id: number; name: string }[] } | null)?.sections ?? []);
  if (sections.length === 0)
    return (
      <main className="space-y-4">
        <PageTitle icon="syllabus" title={t("school.nav.syllabus")} note={t("school.syl.note")} />
        <Panel icon="sections" title={t("school.nav.sections")}>
          <p className="text-sm text-neutral-600">{t("school.routine.needSections")}{" "}
            <Link href="/school/sections" className="font-semibold text-primary-700 underline">{t("school.nav.sections")}</Link></p>
        </Panel>
      </main>
    );
  const sectionId = sections.find((s) => s.id === sp.section)?.id ?? sections[0].id;
  const { data } = await supabase.rpc("school_syllabus_list", { p_section: sectionId });
  const subjects = (data ?? []) as SubjectRow[];
  const day = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const date = (s: string | null) => (s ? day.format(new Date(`${s}T00:00:00Z`)) : "");

  return (
    <main className="space-y-5">
      <PageTitle icon="syllabus" title={t("school.nav.syllabus")} note={t("school.syl.note")} />
      <SectionPicker sections={sections} value={sectionId} basePath="/school/syllabus" />

      {subjects.length === 0 ? (
        <Panel icon="syllabus" title={t("school.nav.syllabus")}><p className="text-sm text-neutral-600">{t("school.syl.none")}</p></Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {subjects.map((s) => {
            const pct = s.total ? Math.round((100 * s.done) / s.total) : 0;
            return (
              <Panel key={s.subject} icon="lessons" title={s.subject}
                action={<span className="text-sm font-semibold text-primary-700">{num(pct)}%</span>}>
                <div className="mb-3">
                  <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-primary-600" style={{ width: `${pct}%` }} /></div>
                  <p className="mt-1 text-xs text-neutral-500">{t("school.syl.doneN", { done: num(s.done), all: num(s.total) })}</p>
                </div>
                <ul className="divide-y divide-neutral-100">
                  {s.chapters.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                      <span className="min-w-0 flex-1">
                        <span className={c.done_on ? "text-neutral-500 line-through" : "text-neutral-900"}>{c.chapter}</span>
                        {c.done_on && <span className="block text-xs text-primary-700">✓ {date(c.done_on)}{c.teacher ? ` · ${c.teacher}` : ""}</span>}
                      </span>
                      <ChapterTick rowId={c.id} done={!!c.done_on} chapter={c.chapter} />
                      <DeleteChapter rowId={c.id} />
                    </li>
                  ))}
                </ul>
              </Panel>
            );
          })}
        </div>
      )}

      <Panel icon="syllabus" title={t("school.syl.addSubject")}><SyllabusForm sectionId={sectionId} /></Panel>
    </main>
  );
}

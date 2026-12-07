import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { MarksSheet, type MarkRow } from "./MarksSheet";

export const metadata = { title: "Marks" };

interface Sheet {
  paper: { id: string; subject: string; full_marks: number; pass_marks: number; exam: string | null; group_code?: "science" | "commerce" | "arts" | null;
    section: { id: string; class_id: number; name: string } | null } | null;
  students: MarkRow[];
}

/** The mark sheet of one paper. Any teacher of the school may fill it in. */
export default async function MarksPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ paper?: string }>;
}) {
  const { id } = await params;
  const { paper } = await searchParams;
  if (!isUuid(id) || !paper || !isUuid(paper)) notFound();
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("exam_paper_marks", { p_paper: paper });
  const sheet = (data ?? null) as Sheet | null;
  if (!sheet?.paper) notFound();
  const sec = sheet.paper.section;

  return (
    <main className="space-y-5">
      <PageTitle icon="marking" title={t("school.exam.marksTitle", { subject: sheet.paper.subject })}
        note={`${sheet.paper.exam ?? ""}${sec ? ` · ${t("class.label")} ${num(sec.class_id)} · ${sec.name}` : ""}${sheet.paper.group_code ? ` · ${t(`group.${sheet.paper.group_code}`)}` : ""}`}
        action={<Link href={`/school/exams/${id}${sec ? `?section=${sec.id}` : ""}`} className="text-sm font-semibold text-primary-700 underline">← {t("school.exam.papers")}</Link>} />
      <Panel icon="marking" title={t("school.exam.marks")}>
        {sheet.students.length === 0
          ? <p className="text-sm text-neutral-600">{t("school.roster.empty")}</p>
          : <MarksSheet paperId={sheet.paper.id} fullMarks={Number(sheet.paper.full_marks)} students={sheet.students} />}
      </Panel>
    </main>
  );
}

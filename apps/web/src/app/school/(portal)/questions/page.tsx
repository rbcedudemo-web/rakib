import { isUuid } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { loadCatalog } from "@/lib/admin/catalog";
import type { BankQuestion } from "@/lib/school/types";
import { BankClient } from "./BankClient";

export const metadata = { title: "Question bank" };

/** The school's own question bank: every teacher of the school writes, imports and uses it. */
export default async function SchoolQuestionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { t } = await getT();
  const classId = Math.min(12, Math.max(6, Number(sp.class) || 9));
  const subjectId = sp.subject && isUuid(sp.subject) ? sp.subject : "";
  const chapterId = sp.chapter && isUuid(sp.chapter) ? sp.chapter : "";
  const q = (sp.q ?? "").slice(0, 80);
  const supabase = await createClient();
  const [{ subjects, chapters }, { data }] = await Promise.all([
    loadCatalog(),
    supabase.rpc("school_bank", { p_class: classId, p_subject_id: subjectId || null, p_chapter_id: chapterId || null, p_q: q || null }),
  ]);
  return (
    <main className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{t("school.bank.title")}</h1>
        <p className="text-sm text-neutral-600">{t("school.bank.note")}</p>
      </div>
      <BankClient
        subjects={subjects.filter((s) => s.is_active)}
        chapters={chapters}
        filter={{ classId, subjectId, chapterId, q }}
        questions={(data ?? []) as BankQuestion[]}
      />
    </main>
  );
}

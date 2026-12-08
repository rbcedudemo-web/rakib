import Link from "next/link";
import { notFound } from "next/navigation";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/cn";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { Badge, Card } from "@/components/ui";
import { AddBankEntry, BankEntryActions } from "./BankForms";

interface CountRow {
  lesson_id: string; lesson_title: string; sequence: number; subject_bn: string; subject_en: string; class_id: number;
  approved: number; to_check: number; hits: number;
}

/** Per lesson: how many answers are in the tutor's bank and how many AI answers wait for a check. */
export async function TutorBankIndex({ basePath }: { basePath: string }) {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("tutor_bank_counts");
  const rows = (data ?? []) as CountRow[];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("bank.title")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">{t("bank.note")}</p>
      </div>
      {rows.length === 0 ? (
        <Card className="text-neutral-600">{t("bank.noLessons")}</Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.lesson_id}>
              <Link href={`${basePath}/${r.lesson_id}`} className="block rounded-card border border-neutral-200 bg-white p-4 shadow-sm hover:border-primary-600">
                <p className="text-xs font-semibold text-primary-700">
                  {t("class.label")} {num(r.class_id)} · {locale === "bn" ? r.subject_bn : r.subject_en}
                </p>
                <p className="mt-0.5 font-semibold text-neutral-900">{num(r.sequence)}. {r.lesson_title}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="green">{t("bank.countApproved", { n: num(r.approved) })}</Badge>
                  {r.to_check > 0 && <Badge tone="amber">{t("bank.countToCheck", { n: num(r.to_check) })}</Badge>}
                  {r.hits > 0 && <Badge tone="gray">{t("bank.countHits", { n: num(r.hits) })}</Badge>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface Entry { id: string; question: string; answer: string; source: "teacher" | "ai"; approved: boolean; hits: number; created_at: string }

/** One lesson's bank: AI answers to check first, then the approved ones; plus a form to add one. */
/** With `bulk` (RBC admin) answers can be ticked, then approved or deleted together. */
export async function TutorBankLesson({ lessonId, backPath, bulk }: { lessonId: string; backPath: string; bulk?: boolean }) {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: lesson }, { data }] = await Promise.all([
    supabase.from("lessons").select("id, title, subject:subjects(name_bn, name_en)").eq("id", lessonId)
      .maybeSingle<{ id: string; title: string; subject: { name_bn: string; name_en: string } | null }>(),
    supabase.from("lesson_qa").select("id, question, answer, source, approved, hits, created_at").eq("lesson_id", lessonId)
      .order("approved").order("hits", { ascending: false }).order("created_at", { ascending: false }).limit(300),
  ]);
  if (!lesson) notFound();
  const entries = (data ?? []) as Entry[];
  const toCheck = entries.filter((e) => !e.approved);
  const approved = entries.filter((e) => e.approved);

  const list = (items: Entry[]) => (
    <ul className="space-y-3">
      {items.map((e) => (
        <li key={e.id}>
          <Card className={cn("space-y-2 border-l-4", e.approved ? "border-l-primary-600" : "border-l-highlight-500")}>
            <div className="flex flex-wrap items-center gap-1.5">
              {bulk && <BulkCheck id={e.id} label={e.question} />}
              <Badge tone={e.source === "ai" ? "amber" : "green"}>{t(e.source === "ai" ? "bank.fromAi" : "bank.fromTeacher")}</Badge>
              {e.approved && <Badge tone="green">{t("bank.approved")}</Badge>}
              {e.hits > 0 && <Badge tone="gray">{t("bank.countHits", { n: num(e.hits) })}</Badge>}
            </div>
            <p className="font-semibold text-neutral-900">{e.question}</p>
            <p className="whitespace-pre-line rounded-lg bg-neutral-50 px-3 py-2 text-sm text-neutral-800">{e.answer}</p>
            <BankEntryActions lessonId={lessonId} id={e.id} question={e.question} answer={e.answer} approved={e.approved} />
          </Card>
        </li>
      ))}
    </ul>
  );

  const page = (
    <div className="space-y-5">
      <div>
        <Link href={backPath} className="text-sm font-semibold text-primary-700 hover:underline">← {t("bank.title")}</Link>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 sm:text-3xl">{lesson.title}</h1>
        {lesson.subject && <p className="text-sm text-neutral-600">{locale === "bn" ? lesson.subject.name_bn : lesson.subject.name_en}</p>}
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">{t("bank.lessonNote")}</p>
      </div>
      <Card>
        <h2 className="mb-2 text-lg font-bold text-neutral-900">{t("bank.addTitle")}</h2>
        <AddBankEntry lessonId={lessonId} />
      </Card>
      {bulk && entries.length > 0 && <BulkBar actions={["on", "delete"]} onLabel="admin.bulk.approve" />}
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-neutral-900">{t("bank.toCheck", { n: num(toCheck.length) })}</h2>
        {toCheck.length === 0 ? <Card className="text-sm text-neutral-600">{t("bank.noneToCheck")}</Card> : list(toCheck)}
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-neutral-900">{t("bank.approvedList", { n: num(approved.length) })}</h2>
        {approved.length === 0 ? <Card className="text-sm text-neutral-600">{t("bank.noneApproved")}</Card> : list(approved)}
      </section>
    </div>
  );
  return bulk ? <AdminBulk kind="tutor" ids={entries.map((e) => e.id)}>{page}</AdminBulk> : page;
}

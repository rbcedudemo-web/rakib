import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { DeleteHomework, MarkForm } from "../../SchoolForms";

export const metadata = { title: "Homework" };

interface View {
  homework: { id: string; class_id: number; subject: string; title: string; instructions: string | null; total_marks: number; due_at: string; teacher_name: string | null };
  students: { student_id: string; name: string | null; code: string | null; submission_id: string | null; submitted_at: string | null;
              answer_text: string | null; image_paths: string[]; marks: number | null; feedback: string | null }[];
}

/** One homework: every student of the class, their answer and photos, marks and comment. */
export default async function HomeworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("homework_view", { p_id: id });
  if (error || !data) notFound();
  const v = data as View;
  const h = v.homework;
  const paths = v.students.flatMap((s) => s.image_paths);
  const { data: signed } = paths.length ? await supabase.storage.from("answer-sheets").createSignedUrls(paths, 3600) : { data: [] };
  const url = new Map<string, string>((signed ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path as string, s.signedUrl as string]));
  const submitted = v.students.filter((s) => s.submission_id).length;

  return (
    <main className="space-y-4">
      <Link href="/school#homework" className="text-sm font-semibold text-primary-700 hover:underline">← {t("school.hw.back")}</Link>
      <Card className="space-y-2">
        <p className="text-xs font-semibold text-primary-700">{t("class.label")} {num(h.class_id)} · {h.subject}{h.teacher_name ? ` · ${h.teacher_name}` : ""}</p>
        <h1 className="text-xl font-bold text-neutral-900 sm:text-2xl">{h.title}</h1>
        {h.instructions && <p className="whitespace-pre-wrap text-neutral-800">{h.instructions}</p>}
        <p className="text-sm text-neutral-600">
          {t("school.hw.total")}: {num(h.total_marks)} · {t("school.hw.due")}: {when.format(new Date(h.due_at))} · {t("school.hw.submittedOf", { n: num(submitted), total: num(v.students.length) })}
        </p>
        <DeleteHomework id={h.id} />
      </Card>
      {v.students.length === 0 && <Card className="text-neutral-600">{t("school.hw.noStudents")}</Card>}
      <ul className="space-y-3">
        {v.students.map((s) => (
          <li key={s.student_id}>
            <Card className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-neutral-900">{s.name ?? "—"} {s.code && <span className="text-xs font-normal text-neutral-500">{s.code}</span>}</span>
                {!s.submission_id ? <Badge tone="gray">{t("school.hw.notSubmitted")}</Badge>
                  : s.marks === null ? <Badge tone="amber">{t("school.hw.toMark")}</Badge>
                  : <Badge tone="green">{num(s.marks)} / {num(h.total_marks)}</Badge>}
              </div>
              {s.submission_id && (
                <>
                  {s.submitted_at && <p className="text-xs text-neutral-500">{t("school.hw.submittedAt")}: {when.format(new Date(s.submitted_at))}</p>}
                  {s.answer_text && <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-neutral-800">{s.answer_text}</p>}
                  {s.image_paths.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {s.image_paths.map((p) => url.get(p) && (
                        <a key={p} href={url.get(p)} target="_blank" rel="noopener noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url.get(p)} alt={t("school.hw.photo")} className="aspect-[3/4] w-full rounded-lg border border-neutral-200 object-cover" />
                        </a>
                      ))}
                    </div>
                  )}
                  <MarkForm submissionId={s.submission_id} total={h.total_marks} marks={s.marks} feedback={s.feedback} />
                </>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </main>
  );
}

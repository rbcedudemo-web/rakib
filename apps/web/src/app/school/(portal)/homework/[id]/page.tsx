import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid, optionLetter, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import type { HomeworkAnswerView, HomeworkItemView } from "@/lib/school/types";
import { Badge, Card } from "@/components/ui";
import { DeleteHomework, MarkForm } from "../../SchoolForms";
import { AnswerMarkForm, OverallComment, StatusBadge } from "./HomeworkMarking";

export const metadata = { title: "Homework" };
export const maxDuration = 60; // "AI দিয়ে দেখাও"

interface View {
  homework: { id: string; class_id: number; subject: string; title: string; instructions: string | null; total_marks: number; due_at: string; teacher_name: string | null; chapter: string | null };
  items: HomeworkItemView[];
  students: { student_id: string; name: string | null; code: string | null; submission_id: string | null; submitted_at: string | null;
              answer_text: string | null; image_paths: string[]; marks: number | null; feedback: string | null; answers: HomeworkAnswerView[] }[];
}

/** One homework: its questions, every student of the class, their answers, marks and advice. */
export default async function HomeworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const supabase = await createClient();
  const [{ data, error }, ai] = await Promise.all([supabase.rpc("homework_view", { p_id: id }), supabase.rpc("school_ai_status")]);
  const aiCredits = Number((ai.data as { credits?: number } | null)?.credits ?? 0);
  if (error || !data) notFound();
  const v = data as View;
  const h = v.homework;
  const paths = v.students.flatMap((s) => [...s.image_paths, ...s.answers.flatMap((a) => a.image_paths)]);
  const { data: signed } = paths.length ? await supabase.storage.from("answer-sheets").createSignedUrls(paths, 3600) : { data: [] };
  const url = new Map<string, string>((signed ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path as string, s.signedUrl as string]));
  const submitted = v.students.filter((s) => s.submission_id).length;
  const hasItems = v.items.length > 0;

  const photos = (list: string[]) => list.length > 0 && (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {list.map((p) => url.get(p) && (
        <a key={p} href={url.get(p)} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url.get(p)} alt={t("school.hw.photo")} className="aspect-[3/4] w-full rounded-lg border border-neutral-200 object-cover" />
        </a>
      ))}
    </div>
  );

  return (
    <main className="space-y-4">
      <Link href="/school#homework" className="text-sm font-semibold text-primary-700 hover:underline">← {t("school.hw.back")}</Link>
      <Card className="space-y-2">
        <p className="text-xs font-semibold text-primary-700">
          {t("class.label")} {num(h.class_id)} · {h.subject}{h.chapter ? ` · ${h.chapter}` : ""}{h.teacher_name ? ` · ${h.teacher_name}` : ""}
        </p>
        <h1 className="text-xl font-bold text-neutral-900 sm:text-2xl">{h.title}</h1>
        {h.instructions && <p className="whitespace-pre-wrap text-neutral-800">{h.instructions}</p>}
        <p className="text-sm text-neutral-600">
          {t("school.hw.total")}: {num(h.total_marks)} · {t("school.hw.due")}: {when.format(new Date(h.due_at))} · {t("school.hw.submittedOf", { n: num(submitted), total: num(v.students.length) })}
        </p>
        {hasItems && (
          <details className="rounded-[10px] bg-neutral-50 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-primary-700">{t("school.hw.questionsN", { n: num(v.items.length) })}</summary>
            <ol className="mt-2 space-y-3">
              {v.items.map((it, i) => (
                <li key={it.id} className="text-sm">
                  <p className="whitespace-pre-line font-semibold text-neutral-900">{num(i + 1)}. {it.prompt} <span className="font-normal text-neutral-500">({t("school.bank.marksN", { n: num(it.marks) })})</span></p>
                  {it.options && (
                    <ul className="grid gap-0.5 sm:grid-cols-2">
                      {it.options.map((o, j) => <li key={j} className={it.correct_index === j ? "font-semibold text-primary-700" : "text-neutral-700"}>{optionLetter(j, it.language)}) {o} {it.correct_index === j && "✓"}</li>)}
                    </ul>
                  )}
                  {it.model_answer && <p className="mt-1 whitespace-pre-line rounded-lg bg-primary-50 px-2 py-1 text-xs"><b>{t("admin.qbank.field.modelAnswer")}:</b> {it.model_answer}</p>}
                </li>
              ))}
            </ol>
          </details>
        )}
        <DeleteHomework id={h.id} />
      </Card>
      {v.students.length === 0 && <Card className="text-neutral-600">{t("school.hw.noStudents")}</Card>}
      <ul className="space-y-3">
        {v.students.map((s) => (
          <li key={s.student_id}>
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-neutral-900">{s.name ?? "—"} {s.code && <span className="text-xs font-normal text-neutral-500">{s.code}</span>}</span>
                {!s.submission_id ? <Badge tone="gray">{t("school.hw.notSubmitted")}</Badge>
                  : s.marks === null ? <Badge tone="amber">{t("school.hw.toMark")}</Badge>
                  : <Badge tone="green">{num(s.marks)} / {num(h.total_marks)}</Badge>}
              </div>
              {s.submission_id && s.submitted_at && <p className="text-xs text-neutral-500">{t("school.hw.submittedAt")}: {when.format(new Date(s.submitted_at))}</p>}
              {s.submission_id && !hasItems && (
                <>
                  {s.answer_text && <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-neutral-800">{s.answer_text}</p>}
                  {photos(s.image_paths)}
                  <MarkForm submissionId={s.submission_id} total={h.total_marks} marks={s.marks} feedback={s.feedback} />
                </>
              )}
              {s.submission_id && hasItems && (
                <>
                  <ol className="space-y-3">
                    {v.items.map((it, i) => {
                      const a = s.answers.find((x) => x.item_id === it.id);
                      if (!a) return null;
                      return (
                        <li key={it.id} className="space-y-2 rounded-[10px] border border-neutral-200 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="line-clamp-2 font-semibold text-neutral-900">{num(i + 1)}. {it.prompt}</span>
                            <span className="flex items-center gap-2">
                              <StatusBadge status={a.status} />
                              {a.marks !== null && a.status !== "pending" && <b className="text-primary-700">{num(a.marks)}/{num(it.marks)}</b>}
                            </span>
                          </div>
                          {it.type === "mcq" ? (
                            <p className="text-sm text-neutral-800">
                              {a.choice === null ? t("school.hw.noAnswer")
                                : <>{t("school.hw.chose")}: {optionLetter(a.choice, it.language)}) {it.options?.[a.choice]} {a.choice === it.correct_index ? "✓" : "✗"}</>}
                            </p>
                          ) : (
                            <>
                              {a.answer_text && <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-sm text-neutral-800">{a.answer_text}</p>}
                              {photos(a.image_paths)}
                              {!a.answer_text && a.image_paths.length === 0 && <p className="text-sm text-neutral-500">{t("school.hw.noAnswer")}</p>}
                              {a.details?.points && a.details.points.length > 0 && (
                                <ul className="space-y-0.5 rounded-lg bg-neutral-50 p-2 text-xs text-neutral-700">
                                  {a.details.points.map((p, j) => <li key={j}>🤖 {p.text}: <b>{num(p.awarded)}/{num(p.max)}</b>{p.comment ? ` · ${p.comment}` : ""}</li>)}
                                </ul>
                              )}
                              {a.details?.teacherNote && <p className="text-xs text-[#7a5300]">🤖 {t("school.hw.aiNote")}: {a.details.teacherNote}</p>}
                              {(a.answer_text || a.image_paths.length > 0 || a.status === "teacher") && <AnswerMarkForm answer={a} max={Number(it.marks)} aiCredits={aiCredits} />}
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  <OverallComment submissionId={s.submission_id} feedback={s.feedback} />
                </>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </main>
  );
}

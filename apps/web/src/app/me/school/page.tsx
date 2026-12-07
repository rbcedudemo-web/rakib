import Link from "next/link";
import { dhakaDay, optionLetter, toBanglaDigits } from "@rupshi/shared";
import { SchoolJoin, type MySchool } from "@/components/school/SchoolJoin";
import { MySchoolRoutine, type MyRoutine } from "@/components/school/MySchoolRoutine";
import { MySchoolNotices, type MyNotices } from "@/components/school/MySchoolNotices";
import { MyExamResults, type MyExam, type MyExamSlot } from "@/components/school/MyExamResults";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import type { MyHomework, MyHomeworkItem } from "@/lib/school/types";
import { Badge, Card } from "@/components/ui";
import { HomeworkAnswer } from "./HomeworkAnswer";
import { HomeworkQuestions } from "./HomeworkQuestions";

export const metadata = { title: "My School" };

/** আমার স্কুল: homework from the student's school (when the school is on the LMS). */
export default async function MySchoolPage() {
  const { profile } = await requireRole("student");
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const supabase = await createClient();
  const [{ data: school }, { data: hw }, { data: routine }, { data: examResults }, { data: examRoutine }, { data: notices }] = await Promise.all([
    supabase.rpc("my_school"), supabase.rpc("my_homework"), supabase.rpc("my_school_routine"),
    supabase.rpc("my_exam_results"), supabase.rpc("my_exam_routine"), supabase.rpc("my_school_notices"),
  ]);
  const mine = (routine ?? {}) as MyRoutine;
  const s = (school ?? {}) as MySchool;
  const list = (hw ?? []) as MyHomework[];
  const paths = list.flatMap((h) => (h.items ?? []).flatMap((i) => i.image_paths));
  const { data: signed } = paths.length ? await supabase.storage.from("answer-sheets").createSignedUrls(paths, 3600) : { data: [] };
  const url = new Map<string, string>((signed ?? []).filter((x) => x.path && x.signedUrl).map((x) => [x.path as string, x.signedUrl as string]));

  /** A sent homework with questions: each answer with marks, advice and (after the due time) the right answer. */
  const results = (items: MyHomeworkItem[]) => (
    <ol className="space-y-2">
      {items.map((it, i) => (
        <li key={it.id} className="space-y-1 rounded-[10px] border border-neutral-200 p-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="whitespace-pre-line font-semibold text-neutral-900">{num(i + 1)}. {it.prompt}</p>
            {it.status === "pending" ? <Badge tone="amber">{t("school.my.waiting")}</Badge>
              : <Badge tone={it.got !== null && Number(it.got) >= Number(it.marks) ? "green" : "gray"}>{num(it.got ?? 0)}/{num(it.marks)}</Badge>}
          </div>
          {it.type === "mcq" ? (
            <ul className="grid gap-0.5 sm:grid-cols-2">
              {(it.options ?? []).map((o, j) => (
                <li key={j} className={it.correct_index === j ? "font-semibold text-primary-700" : it.choice === j ? "font-semibold text-accent-700" : "text-neutral-700"}>
                  {optionLetter(j, it.language)}) {o} {it.choice === j && `← ${t("school.my.yourAnswer")}`} {it.correct_index === j && "✓"}
                </li>
              ))}
            </ul>
          ) : (
            <>
              {it.answer_text && <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-2 text-neutral-800">{it.answer_text}</p>}
              {it.image_paths.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {it.image_paths.map((p) => url.get(p) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={p} src={url.get(p)} alt={t("school.hw.photo")} className="aspect-[3/4] w-full rounded-lg border border-neutral-200 object-cover" />
                  ))}
                </div>
              )}
              {it.points && it.points.length > 1 && (
                <ul className="space-y-0.5 text-xs text-neutral-700">
                  {it.points.map((p, j) => <li key={j}>{p.text}: <b>{num(p.awarded)}/{num(p.max)}</b>{p.comment ? ` · ${p.comment}` : ""}</li>)}
                </ul>
              )}
              {it.feedback && (
                <p className="rounded-lg bg-primary-50 p-2 text-neutral-800">
                  <b>{it.status === "ai" ? `🤖 ${t("school.my.aiAdvice")}` : t("school.my.teacherAdvice")}:</b> {it.feedback}
                </p>
              )}
            </>
          )}
          {it.explanation && <p className="text-xs text-neutral-600">💡 {it.explanation}</p>}
        </li>
      ))}
    </ol>
  );

  return (
    <main className="page max-w-3xl space-y-4 py-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">🏫 {t("home.lms")}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-neutral-700">
          <span className="font-semibold">{s.name || t("home.lmsNoSchool")}</span>
          {s.name && !s.registered && <Badge tone="amber">{t("home.lmsUnregistered")}</Badge>}
          <Link href="/me/settings#school" className="text-sm font-semibold text-primary-700 hover:underline">{t("school.my.change")}</Link>
        </div>
      </div>
      <SchoolJoin school={s} />
      {!s.registered ? (
        <Card className="text-neutral-700">{t("report.school.later")}</Card>
      ) : s.status !== "approved" ? (
        <Card className="text-neutral-700">{t("school.join.homeworkAfter")}</Card>
      ) : (
        <>
          <MySchoolNotices data={(notices ?? { notices: [], calendar: [] }) as MyNotices} t={t} locale={locale} />
          <MySchoolRoutine r={mine} t={t} locale={locale} todayWeekday={dhakaDay().weekday} />
          <MyExamResults results={(examResults ?? []) as MyExam[]} routine={(examRoutine ?? []) as MyExamSlot[]} t={t} locale={locale} />
          <h2 className="pt-1 text-lg font-bold text-neutral-900">{t("school.hw.title.list")}</h2>
          {list.length === 0 ? (
            <Card className="text-neutral-600">{t("school.my.empty")}</Card>
          ) : (
        <ul className="space-y-3">
          {list.map((h) => (
            <li key={h.id}>
              <Card className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-primary-700">{h.subject}{h.teacher_name ? ` · ${h.teacher_name}` : ""}</span>
                  {h.marks !== null ? <Badge tone="green">{num(h.marks)} / {num(h.total_marks)}</Badge>
                    : h.submitted_at ? <Badge tone="amber">{t("school.my.waiting")}</Badge>
                    : h.open ? <Badge tone="gray">{t("school.my.todo")}</Badge>
                    : <Badge tone="gray">{t("school.hw.closed")}</Badge>}
                </div>
                <h2 className="text-lg font-bold text-neutral-900">{h.title}</h2>
                {h.chapter && h.chapter !== h.title && <p className="text-xs text-neutral-500">{h.chapter}</p>}
                {h.instructions && <p className="whitespace-pre-wrap text-neutral-800">{h.instructions}</p>}
                <p className="text-sm text-neutral-600">{t("school.hw.total")}: {num(h.total_marks)} · {t("school.hw.due")}: {when.format(new Date(h.due_at))}</p>
                {h.items?.length > 0 ? (
                  h.submitted_at ? (
                    <div className="space-y-2">
                      {results(h.items)}
                      {h.feedback && <p className="text-sm"><b>{t("school.hw.comment")}:</b> {h.feedback}</p>}
                      {h.open && <p className="text-xs text-neutral-500">{t("school.my.answersAfterDue")}</p>}
                    </div>
                  ) : h.open ? (
                    <HomeworkQuestions homeworkId={h.id} studentId={profile.id} items={h.items} />
                  ) : (
                    <p className="text-sm text-accent-700">{t("school.my.missed")}</p>
                  )
                ) : h.marks !== null ? (
                  <div className="space-y-1 rounded-lg bg-primary-50 p-3">
                    {h.answer_text && <p className="whitespace-pre-wrap text-sm text-neutral-800">{h.answer_text}</p>}
                    {h.feedback && <p className="text-sm"><b>{t("school.hw.comment")}:</b> {h.feedback}</p>}
                  </div>
                ) : h.open ? (
                  <HomeworkAnswer homeworkId={h.id} studentId={profile.id} text={h.answer_text ?? ""} paths={h.image_paths} />
                ) : h.submitted_at ? (
                  <p className="text-sm text-neutral-600">{t("school.my.sentAt")}: {when.format(new Date(h.submitted_at))}</p>
                ) : (
                  <p className="text-sm text-accent-700">{t("school.my.missed")}</p>
                )}
              </Card>
            </li>
          ))}
        </ul>
          )}
        </>
      )}
    </main>
  );
}

import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import type { MyHomework } from "@/lib/school/types";
import { Badge, Card } from "@/components/ui";
import { HomeworkAnswer } from "./HomeworkAnswer";

export const metadata = { title: "My School" };

/** আমার স্কুল: homework from the student's school (when the school is on the LMS). */
export default async function MySchoolPage() {
  const { profile } = await requireRole("student");
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const supabase = await createClient();
  const [{ data: school }, { data: hw }] = await Promise.all([supabase.rpc("my_school"), supabase.rpc("my_homework")]);
  const s = (school ?? {}) as { name: string | null; registered: boolean };
  const list = (hw ?? []) as MyHomework[];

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
      {!s.registered ? (
        <Card className="text-neutral-700">{t("report.school.later")}</Card>
      ) : list.length === 0 ? (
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
                {h.instructions && <p className="whitespace-pre-wrap text-neutral-800">{h.instructions}</p>}
                <p className="text-sm text-neutral-600">{t("school.hw.total")}: {num(h.total_marks)} · {t("school.hw.due")}: {when.format(new Date(h.due_at))}</p>
                {h.marks !== null ? (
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
    </main>
  );
}

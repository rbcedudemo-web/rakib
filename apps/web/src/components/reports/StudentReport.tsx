import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { scoreText } from "@/lib/exam";
import type { MyReportRow } from "@/lib/marking/types";
import type { MyHomework } from "@/lib/school/types";
import { cn } from "@/lib/cn";
import { Badge, ButtonLink, Card } from "@/components/ui";

type Part = "rbc" | "school";

/** Excel (CSV file) and PDF (print page) for the same results. query: "", "?all=1" or "?lesson=<id>". */
export function DownloadButtons({ query, t }: { query: string; t: Awaited<ReturnType<typeof getT>>["t"] }) {
  return (
    <span className="flex flex-wrap gap-2">
      <ButtonLink href={`/reports/download${query}`} prefetch={false} variant="secondary">⬇ {t("report.download")}</ButtonLink>
      <ButtonLink href={`/reports/print${query}`} prefetch={false} target="_blank" variant="secondary">⬇ {t("report.pdf")}</ButtonLink>
    </span>
  );
}

/** The two parts of a student's report, side by side as tabs: My Durshikkhon and My School. */
function Tabs({ part, t }: { part: Part; t: Awaited<ReturnType<typeof getT>>["t"] }) {
  const tab = (p: Part, label: string) => (
    <Link
      href={p === "rbc" ? "/reports" : "/reports?part=school"}
      aria-current={part === p ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 flex-1 items-center justify-center rounded-[10px] px-4 text-sm font-semibold sm:flex-none",
        part === p ? "bg-primary-600 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200 hover:ring-primary-600",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav className="flex gap-2" aria-label={t("report.title")}>
      {tab("rbc", t("home.rbcSubjects"))}
      {tab("school", t("home.lms"))}
    </nav>
  );
}

/** The school part: homework marks from the school LMS; until the school joins it says so. */
async function SchoolReport({ schoolName }: { schoolName: string | null }) {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const date = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  const supabase = await createClient();
  const [{ data: school }, { data: hw }] = await Promise.all([supabase.rpc("my_school"), supabase.rpc("my_homework")]);
  const s = (school ?? {}) as { name: string | null; registered: boolean };
  const marked = ((hw ?? []) as MyHomework[]).filter((h) => h.marks !== null);
  if (!s.registered)
    return (
      <Card className="space-y-2">
        {schoolName ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-neutral-900">{schoolName}</span>
            <Badge tone="amber">{t("home.lmsUnregistered")}</Badge>
          </div>
        ) : (
          <p className="text-neutral-700">
            {t("home.lmsNoSchool")}{" "}
            <Link href="/me/settings#school" className="font-semibold text-primary-700 hover:underline">{t("report.school.settings")}</Link>
          </p>
        )}
        <p className="text-sm text-neutral-600">{t("report.school.later")}</p>
      </Card>
    );
  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <span className="font-semibold text-neutral-900">🏫 {s.name}</span>
        {marked.length > 0 && <DownloadButtons query="?part=school" t={t} />}
      </Card>
      {marked.length === 0 ? (
        <Card className="text-neutral-600">{t("report.school.empty")}</Card>
      ) : (
        <ul className="space-y-2">
          {marked.map((h) => {
            const p = h.total_marks > 0 ? Math.round((100 * Number(h.marks)) / Number(h.total_marks)) : null;
            return (
              <li key={h.id}>
                <Link href="/me/school" className="block rounded-card border border-neutral-200 bg-white p-4 shadow-sm hover:border-primary-600">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900">{h.title}</span>
                    <span className="font-bold tabular-nums text-neutral-900">{num(scoreText(h.marks))} / {num(scoreText(h.total_marks))}{p !== null && <span className="ml-1 text-sm font-semibold text-neutral-500">({num(p)}%)</span>}</span>
                  </div>
                  <div className="mt-1 text-xs text-neutral-500">{h.subject} · {date.format(new Date(h.due_at))}{h.feedback ? ` · ${h.feedback}` : ""}</div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** A student's own results: totals, then one card per lesson grouped by subject. */
export async function StudentReport({ part = "rbc", schoolName = null }: { part?: Part; schoolName?: string | null }) {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const date = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  const supabase = await createClient();
  const [{ data }, { data: keep }, { data: photoKeep }] = await Promise.all([
    supabase.rpc("my_report"), supabase.rpc("report_keep_days"), supabase.rpc("photo_keep_days"),
  ]);
  const rows = (data ?? []) as MyReportRow[];
  const keepDays = Number(keep ?? 365);
  const photoDays = Number(photoKeep ?? 30);

  const attempts = rows.reduce((s, r) => s + Number(r.attempts), 0);
  const pcts = rows.map((r) => r.best_percent).filter((p): p is number => p !== null);
  const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + Number(b), 0) / pcts.length) : null;
  const subjects = [...new Map(rows.map((r) => [r.subject_id, r])).values()];

  return (
    <main className="page max-w-4xl space-y-6 py-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("report.title")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("report.note")}</p>
      </div>
      <Tabs part={part} t={t} />
      {part === "school" ? (
        <SchoolReport schoolName={schoolName} />
      ) : (
      <>
      <Card className="flex flex-wrap items-center justify-between gap-3 border border-highlight-200 bg-highlight-50 p-4">
        <p className="text-sm text-neutral-800">{t("report.keep", { photos: num(photoDays), days: num(keepDays) })}</p>
        {rows.length > 0 && <DownloadButtons query="" t={t} />}
      </Card>
      {rows.length === 0 ? (
        <Card className="text-neutral-600">{t("report.empty")}</Card>
      ) : (
        <>
          <section className="grid grid-cols-3 gap-3">
            {[
              { k: "report.lessonsTaken" as const, v: num(rows.length) },
              { k: "report.attempts" as const, v: num(attempts) },
              { k: "report.average" as const, v: avg === null ? "–" : `${num(avg)}%` },
            ].map((s) => (
              <Card key={s.k} className="p-4 text-center">
                <div className="text-2xl font-bold text-primary-700 sm:text-3xl">{s.v}</div>
                <div className="mt-1 text-xs text-neutral-600 sm:text-sm">{t(s.k)}</div>
              </Card>
            ))}
          </section>
          {subjects.map((s) => (
            <section key={s.subject_id} className="space-y-2">
              <h2 className="text-lg font-bold text-neutral-900">{locale === "bn" ? s.subject_bn : s.subject_en}</h2>
              <ul className="space-y-2">
                {rows.filter((r) => r.subject_id === s.subject_id).map((r) => {
                  const p = r.best_percent;
                  const tone = p === null ? "bg-neutral-300" : p >= 80 ? "bg-primary-600" : p >= 50 ? "bg-highlight-500" : "bg-accent-600";
                  return (
                    <li key={r.lesson_id}>
                      <Link href={`/learn/${r.subject_id}/${r.lesson_id}/exam/${r.last_attempt}`}
                        className="block rounded-card border border-neutral-200 bg-white p-4 shadow-sm transition-colors hover:border-primary-600">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-neutral-900">{num(r.sequence)}. {r.lesson_title}</span>
                          <span className="font-bold tabular-nums text-neutral-900">
                            {num(scoreText(r.best_score))} / {num(scoreText(r.best_max))}
                            {p !== null && <span className="ml-1 text-sm font-semibold text-neutral-500">({num(p)}%)</span>}
                          </span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100" aria-hidden="true">
                          <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(0, Math.min(100, p ?? 0))}%` }} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                          <span>{t("report.col.attempts")}: {num(r.attempts)}</span>
                          <span>· {t("report.col.last")}: {date.format(new Date(r.last_at))}</span>
                          {r.pending && <Badge tone="amber">{t("report.pending")}</Badge>}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
      </>
      )}
    </main>
  );
}

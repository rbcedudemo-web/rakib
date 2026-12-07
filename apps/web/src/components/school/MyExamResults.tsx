import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { Card } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface MyExamSubject { subject: string; marks: number | null; full: number; absent: boolean; pass: boolean; grade: { letter: string; point: number } | null }
export interface MyExam { exam: string; starts_on: string; subjects: MyExamSubject[]; routine: { subject: string; on_date: string | null; starts_at: string | null; room: string | null }[] }
export interface MyExamSlot { exam: string; subject: string; on_date: string; starts_at: string | null; room: string | null; full_marks: number }

type T = (k: MessageKey, v?: Record<string, string | number>) => string;

/** The student's own result card per published exam, plus the coming exam routine. */
export function MyExamResults({ results, routine, t, locale }: { results: MyExam[]; routine: MyExamSlot[]; t: T; locale: string }) {
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const day = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const date = (s: string | null) => (s ? day.format(new Date(`${s}T00:00:00Z`)) : "—");
  const hhmm = (s: string | null) => (s ? num(s.slice(0, 5)) : "—");

  return (
    <div className="space-y-4">
      {routine.length > 0 && (
        <Card className="space-y-2">
          <h2 className="text-lg font-bold text-neutral-900">📅 {t("me.school.examRoutine")}</h2>
          <ul className="divide-y divide-neutral-100 text-sm">
            {routine.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
                <b className="text-neutral-900">{r.subject}</b>
                <span className="text-neutral-600">{r.exam}</span>
                <span className="ml-auto text-neutral-700">{date(r.on_date)} · {hhmm(r.starts_at)}{r.room ? ` · ${r.room}` : ""}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">🏆 {t("me.school.myResults")}</h2>
        {results.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("me.school.noResults")}</p>
        ) : (
          results.map((e) => {
            const got = e.subjects.reduce((s, x) => s + Number(x.marks ?? 0), 0);
            const full = e.subjects.reduce((s, x) => s + Number(x.full), 0);
            const failed = e.subjects.some((x) => !x.pass);
            const gpa = failed ? 0 : e.subjects.reduce((s, x) => s + Number(x.grade?.point ?? 0), 0) / Math.max(1, e.subjects.length);
            return (
              <div key={e.exam} className="rounded-[12px] border border-neutral-200 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <b className="text-neutral-900">{e.exam}</b>
                  <span className="text-sm text-neutral-600">{date(e.starts_on)}</span>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {e.subjects.map((s) => (
                      <tr key={s.subject} className="border-t border-neutral-100">
                        <td className="py-1.5 font-semibold text-neutral-900">{s.subject}</td>
                        <td className={cn("py-1.5 text-right tabular-nums", s.pass ? "text-neutral-700" : "font-semibold text-accent-700")}>
                          {s.absent ? t("school.exam.absent") : s.marks === null ? "—" : num(s.marks)} / {num(s.full)}
                        </td>
                        <td className="w-14 py-1.5 text-right font-semibold text-neutral-900">{s.grade?.letter ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-2 flex flex-wrap gap-2 text-sm">
                  <span className="rounded-full bg-neutral-100 px-3 py-1 font-semibold text-neutral-700">{t("school.exam.total")}: {num(got)} / {num(full)}</span>
                  <span className="rounded-full bg-primary-50 px-3 py-1 font-semibold text-primary-700">{t("school.exam.gpa")}: {num(gpa.toFixed(2))}</span>
                  {failed && <span className="rounded-full bg-accent-50 px-3 py-1 font-semibold text-accent-700">{t("school.exam.failed")}</span>}
                </div>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}

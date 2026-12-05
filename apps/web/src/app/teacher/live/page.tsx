import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, ButtonLink, Card } from "@/components/ui";

export const metadata = { title: "Live schedule" };

interface Row {
  id: string; kind: string; class_id: number | null; title: string; starts_at: string;
  duration_minutes: number; teacher_id: string | null; teacher_name: string | null; mine: boolean | null;
}

/** Teachers' portal: my live classes first, then every teacher's live classes (today and the next 7 days). */
export default async function TeacherLivePage() {
  await requireRole("teacher");
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("live_staff_schedule");
  const all = (data ?? []) as Row[];
  const now = Date.now();
  const end = (r: Row) => new Date(r.starts_at).getTime() + r.duration_minutes * 60_000;
  const dayFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long" });
  const timeFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit" });
  const kindLabel = (k: string) => t(k === "live" ? "nav.live.classes" : k === "ssc_prep" ? "live.kind.ssc" : "live.kind.hsc");
  const part = (rows: Row[]) => {
    const mine = rows.filter((r) => r.mine && end(r) >= now);
    const days = new Map<string, Row[]>();
    for (const r of rows) {
      const d = dayFmt.format(new Date(r.starts_at));
      days.set(d, [...(days.get(d) ?? []), r]);
    }
    return (
      <>
      <section className="space-y-3">
        <h3 className="text-base font-bold text-neutral-900">{t("teacher.live.mine")}</h3>
        {mine.length === 0 ? <Card>{t("teacher.live.noneMine")}</Card> : (
          <ul className="space-y-3">
            {mine.map((r) => {
              const running = now >= new Date(r.starts_at).getTime() && now <= end(r);
              return (
                <li key={r.id}>
                  <Card className="flex flex-wrap items-center justify-between gap-3 border-2 border-primary-500">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {running && <Badge tone="red">● {t("live.now")}</Badge>}
                        <Badge tone={r.kind === "live" ? "green" : "amber"}>{kindLabel(r.kind)}</Badge>
                        <span className="text-xs text-neutral-500">{r.class_id ? t("live.forClass", { n: num(r.class_id) }) : t("live.allClasses")}</span>
                      </div>
                      <h3 className="mt-1 text-lg font-bold text-neutral-900">{r.title}</h3>
                      <p className="text-sm text-neutral-600">{dayFmt.format(new Date(r.starts_at))}, {timeFmt.format(new Date(r.starts_at))} · {t("live.minutes", { n: num(r.duration_minutes) })}</p>
                    </div>
                    <ButtonLink href={`/live/watch/${r.id}`}>{t("live.room.teach")}</ButtonLink>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-bold text-neutral-900">{t("teacher.live.all")}</h3>
        {rows.length === 0 && <Card>{t("teacher.live.none")}</Card>}
        {[...days.entries()].map(([day, list]) => (
          <Card key={day} className="space-y-2">
            <h3 className="font-bold text-neutral-900">{day}</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-neutral-500">
                  <tr><th className="py-1 pr-3">{t("teacher.live.time")}</th><th className="py-1 pr-3">{t("admin.filter.class")}</th><th className="py-1 pr-3">{t("live.admin.title")}</th><th className="py-1">{t("live.admin.teacher")}</th></tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} className={r.mine ? "bg-primary-50 font-semibold" : "border-t border-neutral-100"}>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{timeFmt.format(new Date(r.starts_at))}</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{r.class_id ? num(r.class_id) : t("live.allClasses")}{r.kind !== "live" && ` · ${kindLabel(r.kind)}`}</td>
                      <td className="py-1.5 pr-3">{r.title}</td>
                      <td className="py-1.5">{r.teacher_name ?? t("live.admin.noTeacher")}{r.mine && ` (${t("teacher.live.you")})`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
      </section>
      </>
    );
  };
  const regular = all.filter((r) => r.kind === "live");
  const prep = all.filter((r) => r.kind !== "live");

  return (
    <main className="page max-w-4xl space-y-6 py-8">
      <div>
        <Link href="/teacher" className="text-sm font-semibold text-primary-700 hover:underline">← {t("teacher.title")}</Link>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 sm:text-3xl">{t("teacher.live.title")}</h1>
        <p className="mt-1 text-neutral-600">{t("teacher.live.intro")}</p>
        <nav className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
          <a href="#regular" className="rounded-full bg-primary-50 px-3 py-1 text-primary-700">{t("nav.live.classes")}</a>
          <a href="#prep" className="rounded-full bg-highlight-100 px-3 py-1 text-[#7a5300]">{t("nav.live.prep")}</a>
        </nav>
      </div>
      <section id="regular" className="space-y-4 rounded-card border border-primary-200 p-4">
        <h2 className="text-xl font-bold text-primary-700">{t("nav.live.classes")}</h2>
        {part(regular)}
      </section>
      <section id="prep" className="space-y-4 rounded-card border border-highlight-500/50 p-4">
        <h2 className="text-xl font-bold text-[#7a5300]">{t("nav.live.prep")}</h2>
        {part(prep)}
      </section>
    </main>
  );
}

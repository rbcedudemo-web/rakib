import Link from "next/link";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { getSession, createClient } from "@/lib/supabase/server";
import { Badge, ButtonLink } from "@/components/ui";
import { DateStrip } from "@/components/shell/DateStrip";
import { ActionTile, Panel, StatTile } from "@/components/shell/Tiles";

export const metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

interface Dash {
  students: number; students_today: number; exams_today: number; exams_avg_today: number | null;
  tutor_today: number; tutor_unchecked: number; messages_unread: number; schools: number; school_students: number;
  live_today: { id: string; title: string; kind: string; class_id: number | null; starts_at: string; minutes: number }[];
  recent: { id: string; name: string | null; class_id: number | null; group_code: string | null; created_at: string; subjects: boolean; live: boolean }[];
}

/** The RBC admin's first page: today's numbers, what is waiting, today's live classes, new students, quick actions. */
export default async function AdminHome() {
  const { t, locale } = await getT();
  const bn = locale === "bn";
  const num = (n: number) => (bn ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [session, dashRes, waiting, classWaiting] = await Promise.all([
    getSession(),
    supabase.rpc("admin_dashboard"),
    supabase.rpc("marking_pending_count").then((r) => Number(r.data ?? 0)),
    supabase.rpc("class_requests_pending_count").then((r) => Number(r.data ?? 0)),
  ]);
  const d = (dashRes.data ?? {}) as Partial<Dash>;
  const n = (v: number | null | undefined) => Number(v ?? 0);
  const live = d.live_today ?? [];
  const recent = d.recent ?? [];
  const todo = waiting + classWaiting + n(d.tutor_unchecked) + n(d.messages_unread);

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Dhaka" }).format(new Date()));
  const greet: MessageKey = hour < 12 ? "admin.dash.morning" : hour < 17 ? "admin.dash.afternoon" : "admin.dash.evening";
  const name = session?.profile.full_name?.split(" ")[0] ?? "";
  const time = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const nextLive = live.find((l) => new Date(l.starts_at).getTime() + l.minutes * 60000 > Date.now());
  const ago = (iso: string) => {
    const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(x);
    const at = new Date(iso);
    if (day(at) === day(new Date())) return t("admin.dash.todayAt", { time: time.format(at) });
    return new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(at);
  };
  const waitBadge = (k: number) => (k > 0 ? <Badge tone="red">{t("admin.dash.left", { n: num(k) })}</Badge> : <Badge tone="green">{t("admin.dash.nothingLeft")}</Badge>);
  const link = (href: string) => <Link href={href} className="text-sm font-semibold text-primary-700 hover:underline">{t("admin.dash.all")} →</Link>;

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold leading-tight text-neutral-900 sm:text-[28px]">{t(greet)}{name && `, ${name}`}</h1>
          <p className="mt-1 text-sm text-neutral-600">{todo > 0 ? t("admin.dash.waitingAll", { n: num(todo) }) : t("admin.dash.allDone")}</p>
        </div>
        <DateStrip locale={locale} className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5" />
        <ButtonLink href="/admin/lessons/new">+ {t("admin.dash.newLesson")}</ButtonLink>
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile icon="students" hue="green" value={num(n(d.students))} label={t("admin.stat.students")} href="/admin/students"
          more={t("admin.dash.newToday", { n: num(n(d.students_today)) })} />
        <StatTile icon="results" hue="amber" value={num(n(d.exams_today))} label={t("admin.dash.examsToday")} href="/admin/results"
          more={d.exams_avg_today == null ? t("admin.dash.open") : t("admin.dash.avg", { n: num(n(d.exams_avg_today)) })} />
        <StatTile icon="live" hue="rose" value={num(live.length)} label={t("admin.dash.liveToday")} href="/admin/live"
          more={nextLive ? t("admin.dash.next", { time: time.format(new Date(nextLive.starts_at)) }) : t("admin.dash.open")} />
        <StatTile icon="tutor" hue="violet" value={num(n(d.tutor_today))} label={t("admin.dash.tutorToday")} href="/admin/tutor"
          more={t("admin.dash.toCheck", { n: num(n(d.tutor_unchecked)) })} />
        <StatTile icon="schools" hue="blue" value={num(n(d.schools))} label={t("admin.stat.schools")} href="/admin/schools"
          more={t("admin.dash.schoolStudents", { n: num(n(d.school_students)) })} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel icon="checklist" title={t("admin.dash.todo")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <ActionTile icon="marking" hue="amber" href="/admin/marking" title={t("admin.nav.marking")} note={t("teacher.reviewNote")} badge={waitBadge(waiting)} />
            <ActionTile icon="classChange" hue="blue" href="/admin/class-requests" title={t("classReq.title")} note={t("admin.dash.classReqNote")} badge={waitBadge(classWaiting)} />
            <ActionTile icon="tutor" hue="violet" href="/admin/tutor" title={t("admin.nav.tutor")} note={t("admin.dash.tutorNote")} badge={waitBadge(n(d.tutor_unchecked))} />
            <ActionTile icon="messages" hue="rose" href="/admin/messages" title={t("admin.dash.newMessages")} note={t("admin.dash.messagesNote")} badge={waitBadge(n(d.messages_unread))} />
          </div>
        </Panel>
        <Panel icon="live" title={t("admin.dash.liveToday")} action={link("/admin/live")}>
          {live.length === 0 ? (
            <p className="text-sm text-neutral-600">{t("admin.dash.noLiveToday")}</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {live.map((l) => (
                <li key={l.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-24 shrink-0 text-sm font-semibold tabular-nums text-neutral-900">{time.format(new Date(l.starts_at))}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-neutral-700">{l.title}</span>
                  {l.class_id && <Badge tone="gray">{t("class.label")} {num(l.class_id)}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel icon="students" title={t("admin.dash.recent")} action={link("/admin/students")}>
          {recent.length === 0 ? (
            <p className="text-sm text-neutral-600">{t("admin.students.empty")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead><tr className="border-b border-neutral-200 text-xs text-neutral-500">
                  <th className="py-2 pr-3 font-semibold">{t("admin.students.col.name")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("class.label")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("admin.students.col.package")}</th>
                  <th className="py-2 font-semibold">{t("admin.students.col.joined")}</th>
                </tr></thead>
                <tbody>
                  {recent.map((s) => (
                    <tr key={s.id} className="border-b border-neutral-100 last:border-0">
                      <td className="py-2.5 pr-3 font-semibold text-neutral-900">{s.name ?? "—"}</td>
                      <td className="py-2.5 pr-3 text-neutral-700">
                        {s.class_id ? num(s.class_id) : "—"}{s.group_code && ` · ${t(`group.${s.group_code}` as MessageKey)}`}
                      </td>
                      <td className="py-2.5 pr-3">
                        {s.subjects || s.live
                          ? <Badge tone="green">{[s.subjects && t("home.rbcSubjects"), s.live && t("student.live")].filter(Boolean).join(" + ")}</Badge>
                          : <Badge tone="gray">{t("admin.dash.noPackage")}</Badge>}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-neutral-600">{ago(s.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel icon="settings" title={t("admin.dash.quick")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <ActionTile icon="video" hue="amber" href="/admin/lessons/new" title={t("admin.dash.newLesson")} />
            <ActionTile icon="live" hue="rose" href="/admin/live" title={t("admin.dash.addLive")} />
            <ActionTile icon="notice" hue="green" href="/admin/notices" title={t("admin.dash.giveNotice")} />
            <ActionTile icon="students" hue="blue" href="/admin/students" title={t("admin.dash.studentLogin")} />
          </div>
        </Panel>
      </div>
    </main>
  );
}

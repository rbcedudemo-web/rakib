import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, ButtonLink } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { ActionTile, Panel, StatTile } from "@/components/shell/Tiles";
import Link from "next/link";

export const metadata = { title: "Admin" };

interface SchoolRow { id: string; name: string; district: string | null; is_registered: boolean; students: number; teachers: number; homework: number }

export default async function AdminHome() {
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const head = { count: "exact" as const, head: true };
  const now = new Date().toISOString();
  const [students, teachers, subjects, lessons, waiting, classWaiting, tutorWaiting, liveNext, schoolsRes] = await Promise.all([
    count(supabase.from("profiles").select("id", head).eq("role", "student")),
    count(supabase.from("profiles").select("id", head).eq("role", "teacher")),
    count(supabase.from("subjects").select("id", head).eq("is_active", true)),
    count(supabase.from("lessons").select("id", head)),
    supabase.rpc("marking_pending_count").then((r) => Number(r.data ?? 0)),
    supabase.rpc("class_requests_pending_count").then((r) => Number(r.data ?? 0)),
    count(supabase.from("lesson_qa").select("id", head).eq("approved", false)),
    supabase.from("live_classes").select("id, title, starts_at, kind, class_id").gte("starts_at", now).order("starts_at").limit(4),
    supabase.rpc("admin_schools"),
  ]);
  const schools = ((schoolsRes.data ?? []) as SchoolRow[]).filter((s) => s.is_registered);
  const schoolStudents = schools.reduce((a, s) => a + s.students, 0);
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });

  return (
    <main className="space-y-5">
      <PageTitle icon="dashboard" title={t("admin.title")} note={t("admin.dash.note")} action={<ButtonLink href="/admin/lessons/new">{t("admin.lessons.new")}</ButtonLink>} />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile icon="students" hue="green" value={num(students)} label={t("admin.stat.students")} href="/admin/students" more={t("admin.dash.open")} />
        <StatTile icon="teachers" hue="violet" value={num(teachers)} label={t("admin.stat.teachers")} href="/admin/teachers" more={t("admin.dash.open")} />
        <StatTile icon="subjects" hue="blue" value={num(subjects)} label={t("admin.stat.subjects")} href="/admin/subjects" more={t("admin.dash.open")} />
        <StatTile icon="video" hue="amber" value={num(lessons)} label={t("admin.stat.lessons")} href="/admin/lessons" more={t("admin.dash.open")} />
        <StatTile icon="schools" hue="rose" value={num(schools.length)} label={t("admin.stat.schools")} href="/admin/schools" more={t("admin.dash.schoolStudents", { n: num(schoolStudents) })} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel icon="checklist" title={t("admin.dash.todo")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <ActionTile icon="marking" hue="amber" href="/admin/marking" title={t("marking.title")} note={t("teacher.reviewNote")}
              badge={waiting > 0 ? <Badge tone="amber">{t("teacher.waiting", { n: num(waiting) })}</Badge> : undefined} />
            <ActionTile icon="classChange" hue="blue" href="/admin/class-requests" title={t("classReq.title")} note={t("admin.dash.classReqNote")}
              badge={classWaiting > 0 ? <Badge tone="amber">{t("teacher.waiting", { n: num(classWaiting) })}</Badge> : undefined} />
            <ActionTile icon="tutor" hue="violet" href="/admin/tutor" title={t("admin.nav.tutor")} note={t("admin.dash.tutorNote")}
              badge={tutorWaiting > 0 ? <Badge tone="amber">{t("teacher.waiting", { n: num(tutorWaiting) })}</Badge> : undefined} />
            <ActionTile icon="notice" hue="rose" href="/admin/notices" title={t("notice.admin.title")} note={t("notice.admin.note")} />
          </div>
        </Panel>
        <Panel icon="live" title={t("admin.dash.liveNext")} action={<Link href="/admin/live" className="text-sm font-semibold text-primary-700">{t("admin.dash.all")} →</Link>}>
          {(liveNext.data ?? []).length === 0 ? (
            <p className="text-sm text-neutral-600">{t("admin.dash.noLive")}</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {(liveNext.data ?? []).map((l) => (
                <li key={l.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-28 shrink-0 text-sm font-semibold tabular-nums text-neutral-900">{when.format(new Date(l.starts_at))}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-neutral-700">{l.title}</span>
                  {l.class_id && <Badge tone="gray">{t("class.label")} {num(l.class_id)}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel icon="schools" title={t("admin.dash.schools")} action={<Link href="/admin/schools" className="text-sm font-semibold text-primary-700">{t("admin.dash.all")} →</Link>}>
        <p className="mb-3 text-sm text-neutral-600">{t("admin.dash.schoolsNote")}</p>
        {schools.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("school.admin.empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead><tr className="border-b border-neutral-200 text-xs text-neutral-500">
                <th className="py-2 pr-3 font-semibold">{t("admin.dash.school")}</th>
                <th className="py-2 pr-3 font-semibold">{t("school.stat.students")}</th>
                <th className="py-2 pr-3 font-semibold">{t("school.stat.teachers")}</th>
                <th className="py-2 font-semibold">{t("school.stat.homework")}</th>
              </tr></thead>
              <tbody>
                {schools.slice(0, 8).map((s) => (
                  <tr key={s.id} className="border-b border-neutral-100 last:border-0">
                    <td className="py-2.5 pr-3"><span className="font-semibold text-neutral-900">{s.name}</span>{s.district && <span className="text-neutral-500"> · {s.district}</span>}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{num(s.students)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{num(s.teachers)}</td>
                    <td className="py-2.5 tabular-nums">{num(s.homework)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel icon="settings" title={t("admin.dash.quick")}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <ActionTile icon="video" hue="amber" href="/admin/lessons/new" title={t("admin.lessons.new")} />
          <ActionTile icon="live" hue="rose" href="/admin/live" title={t("admin.dash.addLive")} />
          <ActionTile icon="results" hue="blue" href="/admin/results" title={t("results.title")} />
          <ActionTile icon="site" hue="green" href="/admin/site" title={t("admin.nav.site")} />
        </div>
      </Panel>
    </main>
  );
}

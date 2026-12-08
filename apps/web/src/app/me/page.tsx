import Link from "next/link";
import { boardExamFor, toBanglaDigits, type ClassLevel, type Group, type MessageKey } from "@rupshi/shared";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { BookOpen, IdCard, Lock } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { DateStrip } from "@/components/shell/DateStrip";
import { IconChip } from "@/components/shell/Tiles";
import { SHELL_ICONS, type ShellIconName } from "@/components/shell/icons";
import { cn } from "@/lib/cn";

export const metadata = { title: "Home" };

type Service = "live" | "ssc_prep" | "hsc_prep";

export default async function StudentHome() {
  const { profile } = await requireRole("student");
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();

  const subjectsQuery = supabase
    .from("subjects")
    .select("id, name_bn, name_en, group_code, sort")
    .eq("class_id", profile.class_id!)
    .eq("version", profile.version!)
    .eq("is_active", true)
    .order("sort");
  const [{ data: subjects }, { data: lessons }, { data: progress }, { data: pk }, { data: live }, { data: school }, { data: homework }] = await Promise.all([
    profile.group_code
      ? subjectsQuery.or(`group_code.is.null,group_code.eq.${profile.group_code}`)
      : subjectsQuery.is("group_code", null),
    supabase.from("lessons").select("id, subject_id"), // RLS: only this student's published lessons
    supabase.from("lesson_progress").select("lesson_id, completed_at"),
    supabase.rpc("my_packages"),
    supabase
      .from("live_classes")
      .select("kind, title, starts_at, class_id")
      .gte("starts_at", new Date().toISOString())
      .order("starts_at")
      .limit(20),
    supabase.rpc("my_school"),
    supabase.rpc("my_homework"),
  ]);
  const schoolOnLms = !!(school as { registered?: boolean } | null)?.registered;
  const schoolWaiting = schoolOnLms && (school as { status?: string } | null)?.status !== "approved";
  const homeworkTodo = ((homework ?? []) as { open: boolean; submitted_at: string | null }[]).filter((h) => h.open && !h.submitted_at).length;

  const lessonsBySubject = new Map<string, string[]>();
  for (const l of lessons ?? []) lessonsBySubject.set(l.subject_id, [...(lessonsBySubject.get(l.subject_id) ?? []), l.id]);
  const completed = new Set((progress ?? []).filter((p) => p.completed_at).map((p) => p.lesson_id));
  const packages = (pk ?? {}) as Partial<Record<Service | "subjects", string | null>> & { subjects_paid?: boolean };
  const isMember = (s: Service) => !!packages[s];
  const subjectsOpen = packages.subjects_paid === false || !!packages.subjects;
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", timeZone: "Asia/Dhaka" });
  const nextOf = (s: Service) =>
    (live ?? []).find((x) => x.kind === s && (x.class_id === null || x.class_id === profile.class_id));

  const board = boardExamFor(profile.class_id as ClassLevel);
  const liveButtons: { service: Service; label: MessageKey }[] = [
    { service: "live", label: "student.live" },
    ...(board ? [{ service: `${board}_prep` as Service, label: `student.prep.${board}` as MessageKey }] : []),
  ];
  const timeFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });

  const hues = ["green", "blue", "amber", "violet", "rose"] as const;
  const tile = "flex items-center gap-4 rounded-[16px] border bg-white p-4 transition-colors";

  return (
    <main className="page space-y-5 py-6 sm:py-8">
      <section className="overflow-hidden rounded-[18px] bg-gradient-to-br from-primary-700 to-[#053d2e] p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold sm:text-3xl">{t("student.greeting", { name: profile.full_name ?? "" })}</h1>
            <p className="mt-1 text-primary-100">
              {t("class.label")} {num(profile.class_id!)} · {t(`version.${profile.version!}`)}
              {profile.group_code && <> · {t(`group.${profile.group_code}`)}</>}
            </p>
          </div>
          {profile.student_code && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
              <IdCard aria-hidden="true" className="h-4 w-4" />{t("student.id")}: {profile.student_code}
            </span>
          )}
        </div>
        <div className="mt-4 rounded-xl bg-white px-3 py-2"><DateStrip locale={locale} /></div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label={t("home.cards")}>
        {liveButtons.map(({ service, label }) => {
          const member = isMember(service);
          const next = nextOf(service);
          return (
            <Link key={service} href={member ? (service === "live" ? "/live" : "/live/prep") : "/me/subscription"}
              className={cn(tile, member ? "border-accent-100 hover:border-accent-500" : "border-neutral-200 bg-neutral-50")}>
              {member ? <IconChip icon={service === "live" ? "live" : "exams"} hue="rose" size="lg" /> : <LockChip />}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-neutral-900">{t(label)}</span>
                <span className="block truncate text-sm text-neutral-600">
                  {next ? `${t("student.nextClass")}: ${timeFmt.format(new Date(next.starts_at))}` : t("student.noSchedule")}
                </span>
              </span>
              {member ? <Badge tone="red">{t("student.join")}</Badge> : <Badge tone="gray">{t("student.locked")}</Badge>}
            </Link>
          );
        })}
        {/* আমার দূরশিক্ষণ and আমার স্কুল always sit side by side (Rakib, 5 Dec). */}
        <a href="#subjects" className={cn(tile, "border-primary-100 hover:border-primary-500")}>
          <IconChip icon="subjects" hue="green" size="lg" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-neutral-900">{t("home.rbcSubjects")}</span>
            <span className="block text-sm text-neutral-600">
              {subjectsOpen
                ? packages.subjects ? t("home.subjectsOpenUntil", { date: dateFmt.format(new Date(`${packages.subjects}T12:00:00+06:00`)) }) : t("home.subjectsFree")
                : t("home.subjectsLocked")}
            </span>
          </span>
          {subjectsOpen ? <Badge tone="green">{t("home.open")}</Badge> : <Badge tone="gray">{t("home.freeVideos")}</Badge>}
        </a>
        <Link href={schoolOnLms ? "/me/school" : "/me/settings#school"}
          className={cn(tile, schoolOnLms ? "border-primary-100 hover:border-primary-500" : "border-neutral-200 bg-neutral-50")}>
          {schoolOnLms ? <IconChip icon="schools" hue="blue" size="lg" /> : <IconChip icon="schools" hue="amber" size="lg" />}
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-neutral-900">{t("home.lms")}</span>
            <span className="block truncate text-sm text-neutral-600">{profile.school_name || t("home.lmsNoSchool")}</span>
          </span>
          {schoolOnLms
            ? (schoolWaiting ? <Badge tone="amber">{t("school.join.badge")}</Badge> : homeworkTodo > 0 ? <Badge tone="amber">{t("school.my.todoN", { n: num(homeworkTodo) })}</Badge> : <Badge tone="green">{t("home.open")}</Badge>)
            : <Badge tone="amber">{t("home.lmsUnregistered")}</Badge>}
        </Link>
      </section>

      <nav aria-label={t("home.quick")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([
          { href: "/reports", icon: "results", label: t("home.quick.results") },
          { href: "/live", icon: "live", label: t("home.quick.live") },
          { href: "/me/subscription", icon: "ai", label: t("home.quick.package") },
          { href: "/me/settings", icon: "settings", label: t("home.quick.settings") },
        ] as const).map((q) => (
          <Link key={q.href} href={q.href} className="flex min-h-12 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold text-neutral-800 hover:border-primary-600">
            <QuickIcon name={q.icon} />{q.label}
          </Link>
        ))}
      </nav>

      {!subjectsOpen && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border border-highlight-500/40 bg-highlight-100/60">
          <p className="text-sm text-[#5c3f00]">{t("home.packageNote", { price: num(Number((pk as { subjects_price?: number } | null)?.subjects_price ?? 200)) })}</p>
          <Link href="/me/subscription" className="rounded-[10px] bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">{t("home.getPackage")}</Link>
        </Card>
      )}

      <h2 id="subjects" className="flex scroll-mt-24 items-center gap-2 pt-2 text-xl font-bold text-neutral-900">
        <BookOpen aria-hidden="true" className="h-5 w-5 text-primary-700" />{t("home.rbcSubjects")}
      </h2>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(subjects ?? []).map((s, i) => {
          const ids = lessonsBySubject.get(s.id) ?? [];
          const done = ids.filter((id) => completed.has(id)).length;
          const pct = ids.length ? Math.round((done / ids.length) * 100) : 0;
          const body = (
            <div className={cn("flex h-full items-start gap-3 rounded-[16px] border border-neutral-200 bg-white p-4", ids.length ? "transition-colors hover:border-primary-600" : "opacity-80")}>
              <IconChip icon="bank" hue={hues[i % hues.length]} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-neutral-900">{locale === "bn" ? s.name_bn : s.name_en}</h3>
                  {s.group_code && <Badge tone="green">{t(`group.${s.group_code as Group}`)}</Badge>}
                </div>
                {ids.length ? (
                  <>
                    <p className="mt-0.5 text-sm text-neutral-600">{t("student.lessons", { n: num(ids.length) })} · {num(pct)}%</p>
                    <div className="mt-2 h-1.5 rounded-full bg-neutral-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-1.5 rounded-full bg-primary-500" style={{ width: `${pct}%` }} />
                    </div>
                  </>
                ) : (
                  <p className="mt-1"><Badge tone="amber">{t("common.comingSoon")}</Badge></p>
                )}
              </div>
            </div>
          );
          return ids.length ? <Link key={s.id} href={`/learn/${s.id}`}>{body}</Link> : <div key={s.id}>{body}</div>;
        })}
      </section>
    </main>
  );
}

function LockChip() {
  return <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-neutral-200 text-neutral-500"><Lock aria-hidden="true" className="h-6 w-6" /></span>;
}

function QuickIcon({ name }: { name: ShellIconName }) {
  const Icon = SHELL_ICONS[name];
  return <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-primary-700" />;
}

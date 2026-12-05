import { boardExamFor, toBanglaDigits, type ClassLevel, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { Badge, ButtonLink, Card } from "@/components/ui";

type Kind = "live" | "ssc_prep" | "hsc_prep";
interface Row { id: string; kind: Kind; class_id: number | null; title: string; starts_at: string; duration_minutes: number; teacher_id: string | null }

/** Minutes before the start when the "join" button opens. */
export const JOIN_EARLY_MINUTES = 15;

/** Live class or SSC/HSC prep schedule: today first, then the coming days. Students see their own class; joining needs the package. */
export async function LiveSchedule({ section }: { section: "live" | "prep" }) {
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const session = await getSession();
  const profile = session?.profile;
  const isStudent = profile?.role === "student" && !!profile.class_id;
  const board = isStudent ? boardExamFor(profile!.class_id as ClassLevel) : null;
  const kinds: Kind[] = section === "live" ? ["live"] : isStudent ? (board ? [`${board}_prep` as Kind] : []) : ["ssc_prep", "hsc_prep"];
  const title: MessageKey = section === "live" ? "nav.live.classes" : "nav.live.prep";

  const header = (
    <div>
      <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t(title)}</h1>
      <p className="mt-1 text-neutral-600">{t(section === "live" ? "live.intro" : "live.prepIntro")}</p>
    </div>
  );

  if (section === "prep" && isStudent && !board)
    return <main className="page max-w-3xl space-y-5 py-8">{header}<Card>{t("live.prepNotForClass")}</Card></main>;

  const supabase = await createClient();
  const now = Date.now();
  const [{ data }, { data: pk }] = await Promise.all([
    supabase
      .from("live_classes")
      .select("id, kind, class_id, title, starts_at, duration_minutes, teacher_id")
      .in("kind", kinds)
      .gte("starts_at", new Date(now - 12 * 3600_000).toISOString())
      .lte("starts_at", new Date(now + 8 * 86400_000).toISOString())
      .order("starts_at")
      .limit(60),
    isStudent ? supabase.rpc("my_packages") : Promise.resolve({ data: null }),
  ]);
  const packages = (pk ?? {}) as Partial<Record<Kind, string | null>>;
  const rows = ((data ?? []) as Row[]).filter((r) => !isStudent || r.class_id === null || r.class_id === profile!.class_id);
  const staff = profile?.role === "admin" || profile?.role === "teacher";
  const canHost = (r: Row) => profile?.role === "admin" || (profile?.role === "teacher" && (!r.teacher_id || r.teacher_id === profile.id));

  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit",
  });
  const end = (r: Row) => new Date(r.starts_at).getTime() + r.duration_minutes * 60_000;
  const dhakaDay = (ms: number) => new Date(ms + 6 * 3600_000).toISOString().slice(0, 10);
  const today = dhakaDay(now);
  const todays = rows.filter((r) => dhakaDay(new Date(r.starts_at).getTime()) === today);
  const later = rows.filter((r) => dhakaDay(new Date(r.starts_at).getTime()) > today);
  const anyLocked = isStudent && kinds.some((k) => !packages[k]);

  const card = (r: Row) => {
    const start = new Date(r.starts_at).getTime();
    const running = now >= start && now <= end(r);
    const open = now >= start - JOIN_EARLY_MINUTES * 60_000;
    const ended = now > end(r);
    // students may still enter for 30 minutes after the planned end (the class may run over)
    const closed = now > end(r) + 30 * 60_000;
    return (
      <li key={r.id}>
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {running && <Badge tone="red">● {t("live.now")}</Badge>}
              {ended && <Badge tone="gray">{t("live.ended")}</Badge>}
              {section === "prep" && <Badge tone="amber">{t(r.kind === "ssc_prep" ? "live.kind.ssc" : "live.kind.hsc")}</Badge>}
              <span className="text-xs text-neutral-500">{r.class_id ? t("live.forClass", { n: num(r.class_id) }) : t("live.allClasses")}</span>
            </div>
            <h2 className="mt-1 text-lg font-bold text-neutral-900">{r.title}</h2>
            <p className="text-sm text-neutral-600">{dateFmt.format(new Date(r.starts_at))} · {t("live.minutes", { n: num(r.duration_minutes) })}</p>
          </div>
          {staff ? (
            canHost(r) ? <ButtonLink href={`/live/watch/${r.id}`}>{t("live.room.teach")}</ButtonLink> : null
          ) : isStudent && packages[r.kind] ? (
            closed ? null : open ? (
              <ButtonLink href={`/live/watch/${r.id}`} variant={ended ? "secondary" : "primary"}>{t("live.join")}</ButtonLink>
            ) : (
              <span className="text-sm text-neutral-500">{t("live.opensBefore", { n: num(JOIN_EARLY_MINUTES) })}</span>
            )
          ) : session ? (
            isStudent ? <ButtonLink href="/me/subscription" variant="secondary">🔒 {t("home.getPackage")}</ButtonLink> : null
          ) : (
            <ButtonLink href="/login" variant="secondary">{t("header.login")}</ButtonLink>
          )}
        </Card>
      </li>
    );
  };

  return (
    <main className="page max-w-3xl space-y-5 py-8">
      {header}
      {anyLocked && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border border-highlight-500/40 bg-highlight-100/60">
          <p className="text-sm text-[#5c3f00]">{t("live.lockedNote")}</p>
          <ButtonLink href="/me/subscription">{t("home.getPackage")}</ButtonLink>
        </Card>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">{t("live.today")}</h2>
        {todays.length ? <ul className="space-y-3">{todays.map(card)}</ul> : <p className="text-neutral-500">{t("live.noneToday")}</p>}
      </section>
      {later.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-neutral-900">{t("live.upcoming")}</h2>
          <ul className="space-y-3">{later.map(card)}</ul>
        </section>
      )}
    </main>
  );
}

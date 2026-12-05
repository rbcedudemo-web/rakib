import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isUuid, parseYouTubeId, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { ButtonLink, Card } from "@/components/ui";
import { JOIN_EARLY_MINUTES } from "@/components/live/LiveSchedule";

export const metadata = { title: "Live" };

interface Stream { id: string; kind: string; title: string; starts_at: string; duration_minutes: number; stream_url: string | null }

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("live_stream", { p_id: id });
  const back = (kind?: string) => (kind && kind !== "live" ? "/live/prep" : "/live");

  if (error || !data) {
    if (error?.hint === "live.error.notFound") notFound();
    return (
      <main className="page max-w-3xl space-y-4 py-8">
        <Card className="space-y-3 bg-highlight-100 text-[#7a5300]">
          <p className="font-semibold">🔒 {t("live.error.locked")}</p>
          <ButtonLink href="/me/subscription">{t("home.getPackage")}</ButtonLink>
        </Card>
      </main>
    );
  }
  const s = data as Stream;
  const start = new Date(s.starts_at).getTime();
  const videoId = s.stream_url ? parseYouTubeId(s.stream_url) : null;
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit",
  });
  const tooEarly = Date.now() < start - JOIN_EARLY_MINUTES * 60_000 && session.profile.role === "student";

  return (
    <main className="page max-w-4xl space-y-4 py-6">
      <div>
        <Link href={back(s.kind)} className="text-sm font-semibold text-primary-700 hover:underline">← {t("live.back")}</Link>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 sm:text-3xl">{s.title}</h1>
        <p className="text-sm text-neutral-600">{dateFmt.format(new Date(s.starts_at))} · {t("live.minutes", { n: num(s.duration_minutes) })}</p>
      </div>
      {tooEarly ? (
        <Card>{t("live.opensBefore", { n: num(JOIN_EARLY_MINUTES) })}</Card>
      ) : !s.stream_url ? (
        <Card>{t("live.noLink")}</Card>
      ) : videoId ? (
        <div className="aspect-video w-full overflow-hidden rounded-card bg-black">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
            title={s.title}
            className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      ) : (
        <Card className="space-y-3">
          <p>{t("live.externalNote")}</p>
          <a href={s.stream_url} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-[10px] bg-primary-600 px-4 py-2 font-semibold text-white">{t("live.openLink")}</a>
        </Card>
      )}
    </main>
  );
}

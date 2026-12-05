import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isUuid, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { ButtonLink, Card } from "@/components/ui";
import { LiveRoom } from "@/components/live/LiveRoom";

export const metadata = { title: "Live" };

interface Info { id: string; kind: string; title: string; starts_at: string; duration_minutes: number }

/** The live class room (Daily.co). The database checks the package and the time first. */
export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("live_join", { p_id: id });

  if (error || !data) {
    if (error?.hint === "live.error.notFound") notFound();
    const key = (["live.error.notOpen", "live.error.ended", "live.error.notYourClass"].includes(error?.hint ?? "") ? error!.hint : "live.error.locked") as MessageKey;
    return (
      <main className="page max-w-3xl space-y-4 py-8">
        <Link href="/live" className="text-sm font-semibold text-primary-700 hover:underline">← {t("live.back")}</Link>
        <Card className="space-y-3 bg-highlight-100 text-[#7a5300]">
          <p className="font-semibold">{key === "live.error.locked" ? "🔒 " : ""}{t(key)}</p>
          {key === "live.error.locked" && <ButtonLink href="/me/subscription">{t("home.getPackage")}</ButtonLink>}
        </Card>
      </main>
    );
  }
  const s = data as Info;
  const back = s.kind !== "live" ? "/live/prep" : "/live";
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit",
  });

  return (
    <main className="page max-w-6xl space-y-4 py-6">
      <div>
        <Link href={back} className="text-sm font-semibold text-primary-700 hover:underline">← {t("live.back")}</Link>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 sm:text-3xl">{s.title}</h1>
        <p className="text-sm text-neutral-600">{dateFmt.format(new Date(s.starts_at))} · {t("live.minutes", { n: num(s.duration_minutes) })}</p>
      </div>
      <LiveRoom liveId={s.id} endedHref={back} />
    </main>
  );
}

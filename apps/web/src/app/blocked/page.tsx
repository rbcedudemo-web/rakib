import { redirect } from "next/navigation";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { Card } from "@/components/ui";

export const metadata = { title: "Account paused" };

export default async function BlockedPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, locale } = await getT();
  const supabase = await createClient();
  const { data } = await supabase.from("student_blocks").select("blocked_until").eq("student_id", session.user.id).maybeSingle();
  const until = data?.blocked_until ? new Date(data.blocked_until) : null;
  if (!until || until.getTime() <= Date.now()) redirect("/me");
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(until);
  return (
    <main className="page flex justify-center py-12">
      <Card className="max-w-lg space-y-3 text-center">
        <div className="text-4xl" aria-hidden>⛔</div>
        <h1 className="text-2xl font-bold text-neutral-900">{t("blocked.title")}</h1>
        <p className="text-neutral-700">{t("blocked.body", { until: locale === "bn" ? toBanglaDigits(when) : when })}</p>
        <form action="/logout" method="post"><button className="font-semibold text-primary-700 underline">{t("profile.logout")}</button></form>
      </Card>
    </main>
  );
}

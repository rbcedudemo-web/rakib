import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui";

export const metadata = { title: "Notice" };

export default async function NoticePage() {
  const { t, locale } = await getT();
  const supabase = await createClient();
  const { data: notices } = await supabase
    .from("notices")
    .select("id, title_bn, title_en, body_bn, body_en, published_at")
    .eq("is_active", true)
    .order("published_at", { ascending: false })
    .limit(30);
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" });
  return (
    <main className="page max-w-3xl space-y-5 py-8">
      <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">🔔 {t("nav.notice")}</h1>
      {(notices ?? []).map((n) => (
        <Card key={n.id} className="space-y-1">
          <div className="text-xs text-neutral-500">{dateFmt.format(new Date(n.published_at))}</div>
          <h2 className="text-lg font-bold text-neutral-900">{(locale === "en" && n.title_en) || n.title_bn}</h2>
          <p className="whitespace-pre-line text-neutral-700">{(locale === "en" && n.body_en) || n.body_bn}</p>
        </Card>
      ))}
      {!notices?.length && <p className="text-neutral-500">{t("notice.empty")}</p>}
    </main>
  );
}

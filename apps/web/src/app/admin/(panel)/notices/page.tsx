import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { NewNoticeForm, NoticeRowActions } from "./NoticeForms";

export const metadata = { title: "Notices" };

export default async function AdminNoticesPage() {
  const { t, locale } = await getT();
  const supabase = await createClient();
  const { data: notices } = await supabase
    .from("notices")
    .select("id, title_bn, body_bn, published_at, is_active")
    .order("published_at", { ascending: false })
    .limit(50);
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" });
  return (
    <main className="space-y-5">
      <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("notice.admin.title")}</h1>
      <Card className="space-y-2">
        <h2 className="text-lg font-bold text-neutral-900">{t("notice.admin.new")}</h2>
        <p className="text-sm text-neutral-600">{t("notice.admin.note")}</p>
        <NewNoticeForm />
      </Card>
      <ul className="space-y-3">
        {(notices ?? []).map((n) => (
          <li key={n.id}>
            <Card className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold text-neutral-900">{n.title_bn}</h2>
                {n.is_active ? <Badge tone="green">{t("notice.admin.visible")}</Badge> : <Badge tone="gray">{t("notice.admin.hidden")}</Badge>}
                <span className="text-xs text-neutral-500">{dateFmt.format(new Date(n.published_at))}</span>
              </div>
              <p className="whitespace-pre-line text-sm text-neutral-700">{n.body_bn}</p>
              <NoticeRowActions id={n.id} active={n.is_active} />
            </Card>
          </li>
        ))}
        {!notices?.length && <li className="text-sm text-neutral-500">{t("notice.empty")}</li>}
      </ul>
    </main>
  );
}

import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { NewToggle } from "@/components/admin/ListTools";
import { PageTitle } from "@/components/shell/PortalShell";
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
      <PageTitle icon="notice" title={t("notice.admin.title")} />
      <NewToggle label={t("notice.admin.new")}>
        <p className="mb-2 text-sm text-neutral-600">{t("notice.admin.note")}</p>
        <NewNoticeForm />
      </NewToggle>
      <AdminBulk kind="notices" ids={(notices ?? []).map((n) => n.id)}>
      <BulkBar actions={["off", "on", "delete"]} offLabel="admin.bulk.hide" onLabel="admin.bulk.show" />
      <ul className="mt-3 space-y-3">
        {(notices ?? []).map((n) => (
          <li key={n.id}>
            <Card className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <BulkCheck id={n.id} label={n.title_bn} />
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
      </AdminBulk>
    </main>
  );
}

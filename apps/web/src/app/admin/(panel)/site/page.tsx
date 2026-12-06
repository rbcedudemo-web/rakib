import { getT } from "@/lib/i18n-server";
import { loadSiteContent } from "@/lib/site/content";
import { SiteForm } from "./SiteForm";

export const metadata = { title: "Website texts" };
export const dynamic = "force-dynamic";

export default async function AdminSitePage() {
  const [{ t }, content] = await Promise.all([getT(), loadSiteContent()]);
  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("admin.site.title")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">{t("admin.site.note")}</p>
      </div>
      <SiteForm initial={content} />
    </main>
  );
}

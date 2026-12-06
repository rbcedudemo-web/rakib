import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import type { PackageRow, SettingRow } from "@/lib/admin/students";
import { SettingsForm } from "./SettingsForm";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const { t } = await getT();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_settings");
  const all = (data ?? {}) as { settings?: SettingRow[]; packages?: PackageRow[] };
  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("admin.settings.title")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">{t("admin.settings.note")}</p>
      </div>
      {error || !all.settings ? (
        <Card className="text-accent-700">{t("admin.students.loadFailed")}</Card>
      ) : (
        <SettingsForm settings={all.settings} packages={all.packages ?? []} />
      )}
    </main>
  );
}

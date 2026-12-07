import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import type { HomeworkRow } from "@/lib/school/types";
import { Badge, Card } from "@/components/ui";
import { loadCatalog } from "@/lib/admin/catalog";
import { PageTitle } from "@/components/shell/PortalShell";
import { HomeworkBuilder } from "../HomeworkBuilder";
import { HomeworkList } from "../HomeworkList";

export const metadata = { title: "Homework" };

/** Give homework, and every homework of the school with its submissions and marking. */
export default async function SchoolHomework() {
  const { t, locale } = await getT();
  const supabase = await createClient();
  const [{ data: hw }, catalog] = await Promise.all([supabase.rpc("school_homework"), loadCatalog()]);
  const rows = (hw ?? []) as HomeworkRow[];
  return (
    <main className="space-y-4">
      <PageTitle icon="homework" title={t("school.hw.title.list")} note={t("school.hw.pageNote")} />
      <HomeworkBuilder subjects={catalog.subjects.filter((s) => s.is_active)} />
      {rows.length === 0 ? <Card className="text-neutral-600">{t("school.hw.empty")}</Card> : <HomeworkList rows={rows} locale={locale} t={t} />}
    </main>
  );
}

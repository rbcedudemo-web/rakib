import { formatBdPhone } from "@rupshi/shared";
import { requireSchoolStaff } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { AccountActive, AddAccount } from "@/app/admin/(panel)/schools/SchoolForms";
import { TeacherImport } from "./TeacherImport";
import { BulkBar, BulkCheck, BulkProvider, TeacherDelete } from "@/components/school/Bulk";
import { PageTitle } from "@/components/shell/PortalShell";

export const metadata = { title: "Teachers" };

interface Overview { teachers: { id: string; name: string | null; phone: string | null; active: boolean }[] }

/** School admin: the school's teachers; add by name and mobile number. */
export default async function SchoolTeachers() {
  await requireSchoolStaff(true);
  const { t } = await getT();
  const supabase = await createClient();
  const { data } = await supabase.rpc("school_overview");
  const teachers = ((data ?? {}) as Overview).teachers ?? [];
  return (
    <main className="space-y-4">
      <PageTitle icon="teachers" title={t("school.teachers.title")} note={t("school.teachers.note")} />
      <div className="flex flex-wrap items-start gap-2"><AddAccount label={t("school.teachers.add")} /></div>
      <TeacherImport />
      {teachers.length === 0 ? (
        <Card className="text-neutral-600">{t("school.teachers.empty")}</Card>
      ) : (
        <BulkProvider kind="teachers" ids={teachers.map((x) => x.id)}>
        <BulkBar actions={["off", "on", "delete"]} />
        <ul className="mt-2 space-y-2">
          {teachers.map((x) => (
            <li key={x.id}>
              <Card className="flex flex-wrap items-center gap-2 py-3">
                <BulkCheck id={x.id} label={x.name ?? undefined} />
                <span className="font-semibold text-neutral-900">{x.name ?? "—"}</span>
                <span className="text-sm text-neutral-600">{x.phone ? formatBdPhone(x.phone) : ""}</span>
                {!x.active && <Badge tone="gray">{t("school.account.offBadge")}</Badge>}
                <span className="ml-auto flex items-center gap-1"><AccountActive id={x.id} active={x.active} /><TeacherDelete id={x.id} /></span>
              </Card>
            </li>
          ))}
        </ul>
        </BulkProvider>
      )}
    </main>
  );
}

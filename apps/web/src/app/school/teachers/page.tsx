import { formatBdPhone } from "@rupshi/shared";
import { requireSchoolStaff } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { AccountActive, AddAccount } from "@/app/admin/(panel)/schools/SchoolForms";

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
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{t("school.teachers.title")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("school.teachers.note")}</p>
      </div>
      <AddAccount label={t("school.teachers.add")} />
      {teachers.length === 0 ? (
        <Card className="text-neutral-600">{t("school.teachers.empty")}</Card>
      ) : (
        <ul className="space-y-2">
          {teachers.map((x) => (
            <li key={x.id}>
              <Card className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-neutral-900">{x.name ?? "—"}</span>
                <span className="text-sm text-neutral-600">{x.phone ? formatBdPhone(x.phone) : ""}</span>
                {!x.active && <Badge tone="gray">{t("school.account.offBadge")}</Badge>}
                <span className="ml-auto"><AccountActive id={x.id} active={x.active} /></span>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

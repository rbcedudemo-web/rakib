import { CLASS_LEVELS, formatBdPhone, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { AddTeacher, TeacherActive, TeacherSubjects, type SubjectOption } from "./TeacherForms";

export const metadata = { title: "Teachers" };

interface TeacherRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  is_active: boolean;
  teacher_subjects: { subject_id: string }[];
}

export default async function TeachersPage() {
  const { t, locale } = await getT();
  const supabase = await createClient();
  const [{ data: teachers }, { data: subjects }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, phone, is_active, teacher_subjects(subject_id)")
      .eq("role", "teacher").order("created_at").returns<TeacherRow[]>(),
    supabase.from("subjects").select("id, class_id, version, name_bn, name_en")
      .in("class_id", [...CLASS_LEVELS]).eq("is_active", true).order("class_id").order("version").order("sort").returns<SubjectOption[]>(),
  ]);
  const all = subjects ?? [];
  const byId = new Map(all.map((s) => [s.id, s]));

  const list = teachers ?? [];
  return (
    <main className="space-y-4">
      <PageTitle icon="teachers" title={t("admin.teachers.title")} note={t("admin.teachers.note")} />
      <AddTeacher subjects={all} />
      {list.length === 0 ? (
        <Card className="text-neutral-600">{t("admin.teachers.empty")}</Card>
      ) : (
        <AdminBulk kind="teachers" ids={list.map((x) => x.id)}>
          <div className="space-y-3">
            <BulkBar actions={["off", "on", "delete"]} warn="admin.bulk.teacherWarn" />
            <ul className="divide-y divide-neutral-100 overflow-hidden rounded-card border border-neutral-200 bg-white">
              {list.map((tc) => {
                const mine = tc.teacher_subjects.map((x) => x.subject_id);
                return (
                  <li key={tc.id} className={`flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 ${tc.is_active ? "" : "bg-neutral-50"}`}>
                    <span className="pt-0.5"><BulkCheck id={tc.id} label={tc.full_name ?? undefined} /></span>
                    <div className="w-48 min-w-0 shrink-0">
                      <p className="font-semibold text-neutral-900">{tc.full_name ?? "—"}</p>
                      {tc.phone && <p className="text-xs text-neutral-500">{formatBdPhone(tc.phone)}</p>}
                      {!tc.is_active && <Badge tone="red">{t("admin.teachers.off")}</Badge>}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                      {mine.length === 0 && <span className="text-sm text-neutral-500">{t("admin.teachers.noSubjects")}</span>}
                      {mine.map((id) => {
                        const s = byId.get(id);
                        return s && <Badge key={id} tone="green">{t("class.label")} {locale === "bn" ? toBanglaDigits(s.class_id) : s.class_id} · {locale === "bn" ? s.name_bn : s.name_en}</Badge>;
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <TeacherActive teacherId={tc.id} active={tc.is_active} />
                    </div>
                    <div className="basis-full pl-9"><TeacherSubjects teacherId={tc.id} subjects={all} current={mine} /></div>
                  </li>
                );
              })}
            </ul>
          </div>
        </AdminBulk>
      )}
    </main>
  );
}

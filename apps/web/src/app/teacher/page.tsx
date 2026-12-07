import { toBanglaDigits } from "@rupshi/shared";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { ActionTile } from "@/components/shell/Tiles";
import { Badge, Card } from "@/components/ui";

export const metadata = { title: "Teacher" };

interface Row {
  subject: { id: string; name_bn: string; name_en: string; class_id: number; version: string } | null;
}

export default async function TeacherHome() {
  const { profile } = await requireRole("teacher");
  const { t, locale } = await getT();
  const supabase = await createClient();
  const { data } = await supabase
    .from("teacher_subjects")
    .select("subject:subjects(id, name_bn, name_en, class_id, version)")
    .eq("teacher_id", profile.id)
    .returns<Row[]>();
  const subjects = (data ?? []).flatMap((r) => (r.subject ? [r.subject] : []));
  const { data: waitingData } = await supabase.rpc("marking_pending_count");
  const waiting = Number(waitingData ?? 0);

  return (
    <main className="space-y-5">
      <PageTitle icon="dashboard" title={t("teacher.title")} note={profile.full_name ?? undefined} />
      <section className="grid gap-3 sm:grid-cols-2">
        <ActionTile icon="marking" hue="amber" href="/teacher/review" title={t("teacher.review")} note={t("teacher.reviewNote")}
          badge={waiting > 0 ? <Badge tone="amber">{t("teacher.waiting", { n: locale === "bn" ? toBanglaDigits(waiting) : waiting })}</Badge> : undefined} />
        <ActionTile icon="results" hue="blue" href="/teacher/students" title={t("teacher.results")} note={t("teacher.resultsNote")} />
        <ActionTile icon="live" hue="rose" href="/teacher/live" title={t("teacher.live.title")} note={t("teacher.live.cardNote")} />
        <ActionTile icon="tutor" hue="violet" href="/teacher/tutor" title={t("teacher.tutor")} note={t("teacher.tutorNote")} />
      </section>
      <h2 className="mb-3 mt-2 text-xl font-bold text-neutral-900">{t("teacher.subjects")}</h2>
      {subjects.length === 0 ? (
        <Card>{t("teacher.none")}</Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((s) => (
            <Card key={s.id}>
              <div className="text-xs font-semibold text-primary-700">
                {t("class.label")} {locale === "bn" ? toBanglaDigits(s.class_id) : s.class_id} ·{" "}
                {t(`version.${s.version as "bangla"}`)}
              </div>
              <div className="mt-1 text-lg font-semibold">{locale === "bn" ? s.name_bn : s.name_en}</div>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}

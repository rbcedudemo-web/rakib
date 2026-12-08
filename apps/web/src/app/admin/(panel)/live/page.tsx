import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, ButtonLink, Card } from "@/components/ui";
import { liveConfigured } from "@/lib/live/livekit";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { NewToggle } from "@/components/admin/ListTools";
import { LiveForm, LiveRowActions, type LiveRow, type TeacherOption } from "./LiveForms";

export const metadata = { title: "Live classes" };

export default async function AdminLivePage() {
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data }, { data: tData }] = await Promise.all([
    supabase.rpc("live_admin_list"),
    supabase.from("profiles").select("id, full_name, phone").eq("role", "teacher").eq("is_active", true).order("full_name"),
  ]);
  const rows = (data ?? []) as LiveRow[];
  const teachers = (tData ?? []) as TeacherOption[];
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "long", hour: "numeric", minute: "2-digit",
  });
  const kindLabel = (k: string) => t(k === "live" ? "nav.live.classes" : k === "ssc_prep" ? "live.kind.ssc" : "live.kind.hsc");
  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("live.admin.pageTitle")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("live.admin.intro")}</p>
      </div>
      {!liveConfigured() && <Card className="border border-accent-200 bg-accent-50 text-sm font-semibold text-accent-700">{t("live.admin.noService")}</Card>}
      <NewToggle label={t("live.admin.new")}>
        <LiveForm teachers={teachers} />
      </NewToggle>
      <AdminBulk kind="live" ids={rows.map((r) => r.id)}>
      <BulkBar />
      <ul className="mt-3 space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <Card className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <BulkCheck id={r.id} label={r.title} />
                <Badge tone={r.kind === "live" ? "green" : "amber"}>{kindLabel(r.kind)}</Badge>
                <span className="text-xs text-neutral-500">{r.class_id ? t("live.forClass", { n: num(r.class_id) }) : t("live.allClasses")}</span>
              </div>
              <h2 className="font-bold text-neutral-900">{r.title}</h2>
              <p className="text-sm text-neutral-700">👩‍🏫 {r.teacher_name ?? t("live.admin.noTeacher")}</p>
              <p className="text-sm text-neutral-600">{dateFmt.format(new Date(r.starts_at))} · {t("live.minutes", { n: num(r.duration_minutes) })}</p>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/live/watch/${r.id}`}>{t("live.room.teach")}</ButtonLink>
              </div>
              <LiveRowActions row={r} teachers={teachers} />
            </Card>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-neutral-500">{t("live.none")}</li>}
      </ul>
      </AdminBulk>
    </main>
  );
}

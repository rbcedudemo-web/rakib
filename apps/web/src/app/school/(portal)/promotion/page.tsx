import { redirect } from "next/navigation";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { PromotionForm, type PromoStudent } from "./PromotionForm";

export const metadata = { title: "Promotion" };

interface Row { section_id: string; class_id: number; name: string; students: number; to_class: number | null }

/** One-click promotion: preview, pick who stays back, then move the whole list up. */
export default async function PromotionPage() {
  if ((await getSession())?.profile.role !== "school_admin") redirect("/school");
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: prev }, { data: roster }, { data: setup }] = await Promise.all([
    supabase.rpc("school_promotion_preview"), supabase.rpc("school_roster_list"), supabase.rpc("school_setup"),
  ]);
  const rows = (prev ?? []) as Row[];
  const students = ((roster ?? []) as PromoStudent[]);
  const year = (setup as { year?: { name: string; starts_on: string; ends_on: string } | null } | null)?.year;
  const next = (s: string | undefined, d: string) => (s ? `${Number(s.slice(0, 4)) + 1}${s.slice(4)}` : d);
  const nextName = year && /^\d{4}$/.test(year.name) ? String(Number(year.name) + 1) : "";

  return (
    <main className="space-y-5">
      <PageTitle icon="promotion" title={t("school.nav.promotion")} note={t("school.promo.note")} />
      <Panel icon="checklist" title={t("school.promo.preview")}>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => (
            <li key={r.section_id} className="flex items-center gap-2 rounded-[12px] border border-neutral-200 p-3 text-sm">
              <b className="text-neutral-900">{t("class.label")} {num(r.class_id)} · {r.name}</b>
              <span className="text-neutral-500">{t("school.promo.studentsN", { n: num(r.students) })}</span>
              <span className={r.to_class ? "ml-auto font-semibold text-primary-700" : "ml-auto font-semibold text-[#7a5300]"}>
                {r.to_class ? t("school.promo.goesTo", { class: num(r.to_class) }) : t("school.promo.finishes")}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-neutral-500">{t("school.promo.rbcNote")}</p>
      </Panel>
      <Panel icon="promotion" title={t("school.promo.go")}>
        <PromotionForm students={students} suggestName={nextName}
          suggestStart={next(year?.starts_on, "")} suggestEnd={next(year?.ends_on, "")} />
      </Panel>
    </main>
  );
}

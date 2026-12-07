import Link from "next/link";
import { redirect } from "next/navigation";
import type { MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { cn } from "@/lib/cn";

export const metadata = { title: "Change log" };

const AREAS = ["routine", "roster", "section", "exam", "marks", "calendar", "notice", "year", "leave"] as const;
interface Line { id: number; area: string; action: "insert" | "update" | "delete" | "promote"; summary: string; at: string; by: string | null }
const ACT: Record<Line["action"], string> = {
  insert: "bg-primary-50 text-primary-700", update: "bg-[#e6eefc] text-[#2563c9]",
  delete: "bg-accent-50 text-accent-700", promote: "bg-[#efe8fb] text-[#6d3fc0]",
};

/** Who changed what, and when — school admin only. */
export default async function LogPage({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  if ((await getSession())?.profile.role !== "school_admin") redirect("/school");
  const { area } = await searchParams;
  const pick = AREAS.find((a) => a === area) ?? null;
  const { t, locale } = await getT();
  const supabase = await createClient();
  const { data } = await supabase.rpc("school_change_log_list", { p_area: pick, p_limit: 200 });
  const lines = (data ?? []) as Line[];
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const chip = (href: string, label: string, on: boolean) => (
    <Link key={href} href={href} className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", on ? "bg-primary-600 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200")}>{label}</Link>
  );
  return (
    <main className="space-y-5">
      <PageTitle icon="log" title={t("school.nav.log")} note={t("school.log.note")} />
      <div className="flex flex-wrap gap-2">
        {chip("/school/log", t("school.log.all"), !pick)}
        {AREAS.map((a) => chip(`/school/log?area=${a}`, t(`school.log.area.${a}` as MessageKey), pick === a))}
      </div>
      <Panel icon="log" title={t("school.nav.log")}>
        {lines.length === 0 ? <p className="text-sm text-neutral-600">{t("school.log.none")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {lines.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", ACT[l.action])}>{t(`school.log.${l.action}` as MessageKey)}</span>
                <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-700">{t(`school.log.area.${l.area}` as MessageKey)}</span>
                <span className="min-w-0 flex-1 text-neutral-900">{l.summary}</span>
                <span className="text-xs text-neutral-500">{l.by ?? "—"} · {when.format(new Date(l.at))}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </main>
  );
}

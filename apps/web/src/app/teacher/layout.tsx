import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { PortalShell, type ShellGroup } from "@/components/shell/PortalShell";
import { ShellTop } from "@/components/shell/ShellTop";

/** The RBC teacher portal, inside the same portal frame as the admin. */
export default async function TeacherLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireRole("teacher");
  const { t, locale } = await getT();
  const supabase = await createClient();
  const waiting = await supabase.rpc("marking_pending_count").then((r) => Number(r.data ?? 0));
  const groups: ShellGroup[] = [
    { items: [
      { href: "/teacher", label: t("admin.nav.dashboard"), icon: "dashboard", exact: true },
      { href: "/teacher/review", label: t("teacher.review"), icon: "marking", badge: waiting },
      { href: "/teacher/live", label: t("teacher.live.title"), icon: "live" },
      { href: "/teacher/students", label: t("teacher.results"), icon: "results" },
      { href: "/teacher/tutor", label: t("teacher.tutor"), icon: "tutor" },
    ] },
  ];
  return (
    <PortalShell storageKey="teacher" brand={{ title: t("teacher.title"), subtitle: profile.full_name ?? "", icon: "teachers" }} groups={groups}
      top={<ShellTop title={t("teacher.title")} who={profile.full_name ?? undefined} locale={locale} />}>
      {children}
    </PortalShell>
  );
}
